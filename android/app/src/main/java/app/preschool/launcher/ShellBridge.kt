package app.preschool.launcher

import android.webkit.JavascriptInterface
import org.json.JSONObject

/**
 * Exposed to the web app as window.KidsShell (see web/runtime/bridge.js).
 * Only pages from the app's own origin are loaded, so only our code can call this.
 * Methods run on a WebView background thread; UI work is posted to the main thread.
 */
class ShellBridge(private val activity: MainActivity) {
    private val prefs = Prefs(activity)

    private fun ui(block: () -> Unit) = activity.runOnUiThread(block)

    @JavascriptInterface fun exitKiosk() = ui { Kiosk.exit(activity) }
    @JavascriptInterface fun enterKiosk() = ui { Kiosk.enter(activity) }
    @JavascriptInterface fun releaseDeviceOwner() = ui { Kiosk.release(activity) }

    @JavascriptInterface fun speak(text: String, rate: Double) = activity.speak(text, rate.toFloat())
    @JavascriptInterface fun stopSpeaking() = activity.stopSpeaking()

    @JavascriptInterface fun reportHealthy() = ui { activity.onHealthy() }

    @JavascriptInterface fun info(): String = JSONObject().apply {
        put("shell", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        put("pack", PackStore(activity).activeVersion { PackStore.bundledVersion(activity) }.toString())
        put("channel", BuildConfig.UPDATE_CHANNEL)
        put("deviceOwner", Kiosk.isDeviceOwner(activity))
        put("updatesConfigured", BuildConfig.UPDATE_PUBLIC_KEY.length == 64)
        put("lastUpdate", prefs.lastUpdate)
    }.toString()

    @JavascriptInterface fun checkForUpdates() = UpdateWorker.checkNow(activity)
    @JavascriptInterface fun rollback() = ui {
        PackStore(activity).rollback()
        activity.reloadContent()
    }
    @JavascriptInterface fun setUpdateMode(mode: String) {
        if (mode in setOf("auto", "ask", "off")) prefs.updateMode = mode
    }

    @JavascriptInterface fun setVolumeCap(pct: Int) {
        prefs.volumeCap = pct
        ui { activity.applyCaps() }
    }
    @JavascriptInterface fun setBrightnessCap(pct: Int) {
        prefs.brightnessCap = pct
        ui { activity.applyCaps() }
    }

    @JavascriptInterface fun printPage() = ui { activity.printPage() }
}
