package app.preschool.launcher

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.DateFormat
import java.util.Calendar
import java.util.Date
import java.util.concurrent.TimeUnit

/**
 * Over-the-air updates from GitHub Releases.
 *
 * Runs every hour; in "auto" mode it only does anything between 1:00 and 5:00
 * while charging. A parent's "Check now" runs it right away, in every mode.
 *
 * 1. Download manifest.json and manifest.json.sig; check the Ed25519 signature.
 * 2. If the manifest lists a newer app (shell) APK: download, check SHA-256, install
 *    silently (device owner). The new app restarts and picks up packs next run.
 * 3. Else if it lists a newer content pack this app can run: download, check
 *    SHA-256, unpack into the free slot as a trial (see PackStore).
 */
class UpdateWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {

    override suspend fun doWork(): Result {
        val ctx = applicationContext
        val prefs = Prefs(ctx)
        val force = inputData.getBoolean(KEY_FORCE, false)
        if (!force) {
            if (prefs.updateMode != "auto") return Result.success()
            val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
            if (hour !in 1..4 || !isCharging(ctx)) return Result.success()
            if (prefs.lastUpdate.startsWith(today()) && "failed" !in prefs.lastUpdate) return Result.success()
        }
        if (BuildConfig.UPDATE_REPO.isBlank() || BuildConfig.UPDATE_PUBLIC_KEY.length != 64) {
            prefs.lastUpdate = "${today()} - updates are not set up in this build (no public key)"
            return Result.success()
        }

        val wifiWasOn = Kiosk.isWifiOn(ctx)
        if (!wifiWasOn) Kiosk.setWifi(ctx, true)
        val message = try {
            waitForNetwork(ctx)
            runUpdate(ctx)
        } catch (e: Exception) {
            Log.w(TAG, "update failed", e)
            "failed: ${e.message ?: e.javaClass.simpleName}"
        } finally {
            if (!wifiWasOn && !prefs.unlocked) Kiosk.setWifi(ctx, false)
        }
        prefs.lastUpdate = "${today()} ${DateFormat.getTimeInstance(DateFormat.SHORT).format(Date())} - $message"
        return Result.success()
    }

    private fun runUpdate(ctx: Context): String {
        val repo = BuildConfig.UPDATE_REPO
        val base = if (BuildConfig.UPDATE_CHANNEL == "test") {
            "https://github.com/$repo/releases/download/channel-test/"
        } else {
            "https://github.com/$repo/releases/latest/download/"
        }
        val body = download(base + "manifest.json", 256 * 1024)
        val sig = String(download(base + "manifest.json.sig", 4096))
        if (!ManifestVerifier.verify(body, sig, BuildConfig.UPDATE_PUBLIC_KEY)) {
            return "rejected: manifest signature is not valid"
        }
        val manifest = JSONObject(String(body))

        manifest.optJSONObject("shell")?.let { shell ->
            if (shell.getInt("versionCode") > BuildConfig.VERSION_CODE) {
                val apk = fetchVerified(shell)
                ApkInstaller.install(ctx, apk)
                return "installing app ${shell.optString("versionName")}"
            }
        }

        val pack = manifest.optJSONObject("pack") ?: return "up to date"
        val store = PackStore(ctx)
        val version = pack.getInt("version")
        val current = store.activeVersion { PackStore.bundledVersion(ctx) }
        return when {
            version <= current -> "up to date (content v$current)"
            store.isBad(version) -> "skipped content v$version (it failed before)"
            pack.optInt("minShell", 1) > BuildConfig.SHELL_API -> "content v$version needs a newer app"
            else -> {
                val zip = fetchVerified(pack)
                store.installTrial(ByteArrayInputStream(zip), version)
                onPackInstalled?.invoke()
                "installed content v$version"
            }
        }
    }

    private fun fetchVerified(entry: JSONObject): ByteArray {
        val size = entry.getLong("size")
        val bytes = download(entry.getString("url"), size + 1)
        if (bytes.size.toLong() != size || ManifestVerifier.sha256Hex(bytes) != entry.getString("sha256")) {
            throw IOException("downloaded ${entry.optString("file")} does not match the manifest")
        }
        return bytes
    }

    private fun download(url: String, maxBytes: Long): ByteArray {
        var target = URL(url)
        repeat(5) {
            val conn = (target.openConnection() as HttpURLConnection).apply {
                connectTimeout = 20_000
                readTimeout = 60_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "kids-launcher-updater")
            }
            try {
                val code = conn.responseCode
                if (code in 300..399) {
                    target = URL(target, conn.getHeaderField("Location") ?: throw IOException("redirect without location"))
                    return@repeat
                }
                if (code != 200) throw IOException("HTTP $code for ${target.path.substringAfterLast('/')}")
                conn.inputStream.use { input ->
                    val out = java.io.ByteArrayOutputStream()
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        if (out.size() > maxBytes) throw IOException("file larger than expected")
                    }
                    return out.toByteArray()
                }
            } finally {
                conn.disconnect()
            }
        }
        throw IOException("too many redirects")
    }

    private suspend fun waitForNetwork(ctx: Context) {
        val cm = ctx.getSystemService(ConnectivityManager::class.java)
        repeat(60) {
            val caps = cm.getNetworkCapabilities(cm.activeNetwork)
            if (caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true) return
            delay(1000)
        }
        throw IOException("no internet connection")
    }

    companion object {
        private const val TAG = "UpdateWorker"
        private const val KEY_FORCE = "force"

        /** Set by MainActivity so a new pack can be shown right away. */
        @Volatile var onPackInstalled: (() -> Unit)? = null

        fun schedule(ctx: Context) {
            val req = PeriodicWorkRequestBuilder<UpdateWorker>(1, TimeUnit.HOURS).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("updates", ExistingPeriodicWorkPolicy.KEEP, req)
        }

        fun checkNow(ctx: Context) {
            val req = OneTimeWorkRequestBuilder<UpdateWorker>().setInputData(workDataOf(KEY_FORCE to true)).build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("update-now", ExistingWorkPolicy.KEEP, req)
        }

        private fun today() = android.text.format.DateFormat.format("yyyy-MM-dd", Date()).toString()

        private fun isCharging(ctx: Context): Boolean {
            val status = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                ?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: return false
            return status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        }
    }
}
