package app.preschool.launcher

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.util.zip.ZipInputStream

/**
 * Content packs live in two slots, files/packs/a and files/packs/b (A/B).
 *
 * A new pack is unpacked into the slot that is not active and starts as a
 * "trial". The web app calls reportHealthy() once the home screen draws; that
 * makes the trial the active pack. If the trial fails to report healthy twice,
 * the shell goes back to the previous pack and never offers that version again.
 * With no pack installed, the copy bundled in the APK (assets/web) is used.
 */
class PackStore(context: Context) {
    private val prefs = Prefs(context)
    private val root = File(context.filesDir, "packs")

    private fun slotDir(slot: String) = File(root, slot)

    /** The folder to serve this launch, or null for the bundled pack. */
    fun dirForLaunch(): File? {
        val trial = prefs.trialSlot
        if (trial != null) {
            if (prefs.trialLaunches >= MAX_TRIAL_LAUNCHES) {
                rejectTrial()
            } else {
                prefs.trialLaunches = prefs.trialLaunches + 1
                return slotDir(trial)
            }
        }
        return prefs.activeSlot?.let(::slotDir)?.takeIf { File(it, "index.html").exists() }
    }

    fun isTrialRunning() = prefs.trialSlot != null

    /** Version of the pack that will be served now (bundled pack reads from assets). */
    fun activeVersion(bundled: () -> Int): Int {
        val slot = prefs.trialSlot ?: prefs.activeSlot ?: return bundled()
        return readVersion(slotDir(slot)) ?: bundled()
    }

    fun isBad(version: Int) = version in prefs.badPackVersions

    /** Unpacks a verified zip into the free slot and starts a trial. */
    fun installTrial(zip: InputStream, expectedVersion: Int) {
        val slot = if (prefs.activeSlot == "a") "b" else "a"
        val dir = slotDir(slot)
        dir.deleteRecursively()
        dir.mkdirs()
        val base = dir.canonicalPath + File.separator
        ZipInputStream(zip).use { zin ->
            while (true) {
                val entry = zin.nextEntry ?: break
                val out = File(dir, entry.name)
                // Refuse entries that would escape the slot folder (zip slip).
                require(out.canonicalPath.startsWith(base)) { "bad entry ${entry.name}" }
                if (entry.isDirectory) { out.mkdirs(); continue }
                out.parentFile?.mkdirs()
                out.outputStream().use { zin.copyTo(it) }
            }
        }
        val v = readVersion(dir)
        require(v == expectedVersion && File(dir, "index.html").exists()) { "pack contents do not match manifest" }
        prefs.trialLaunches = 0
        prefs.trialSlot = slot
    }

    /** Called when the web app reports that the home screen rendered. */
    fun markHealthy() {
        val trial = prefs.trialSlot ?: return
        prefs.previousSlot = prefs.activeSlot
        prefs.activeSlot = trial
        prefs.trialSlot = null
        prefs.trialLaunches = 0
    }

    /** A trial pack failed: forget it and never install that version again. */
    fun rejectTrial() {
        val trial = prefs.trialSlot ?: return
        readVersion(slotDir(trial))?.let { prefs.badPackVersions = prefs.badPackVersions + it }
        prefs.trialSlot = null
        prefs.trialLaunches = 0
        slotDir(trial).deleteRecursively()
    }

    /** Parent asked to go back: previous pack if there is one, else the bundled pack. */
    fun rollback() {
        if (prefs.trialSlot != null) { rejectTrial(); return }
        val active = prefs.activeSlot ?: return
        readVersion(slotDir(active))?.let { prefs.badPackVersions = prefs.badPackVersions + it }
        val prev = prefs.previousSlot?.takeIf { File(slotDir(it), "index.html").exists() && it != active }
        prefs.activeSlot = prev
        prefs.previousSlot = null
    }

    private fun readVersion(dir: File): Int? = try {
        JSONObject(File(dir, "pack.json").readText()).getInt("version")
    } catch (e: Exception) { null }

    companion object {
        const val MAX_TRIAL_LAUNCHES = 2
        fun bundledVersion(context: Context): Int = try {
            context.assets.open("web/pack.json").bufferedReader().use { JSONObject(it.readText()).getInt("version") }
        } catch (e: Exception) { 0 }
    }
}
