package app.preschool.launcher

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.media.AudioManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintManager
import android.speech.tts.TextToSpeech
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.File
import java.util.Locale

/**
 * The whole launcher is a full-screen WebView showing the active content pack.
 * Pages are served from https://appassets.androidplatform.net/app/ by
 * WebViewAssetLoader; every other address is blocked, so the child can never
 * reach the open web from inside the launcher.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var prefs: Prefs
    private lateinit var packs: PackStore
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val main = Handler(Looper.getMainLooper())
    private var healthy = false

    /** Serves either the installed pack folder or the copy bundled in the APK. */
    private var contentHandler: WebViewAssetLoader.PathHandler? = null
    private lateinit var loader: WebViewAssetLoader

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        packs = PackStore(this)
        Kiosk.applyPolicies(this)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        loader = WebViewAssetLoader.Builder()
            .addPathHandler("/app/") { path -> contentHandler?.handle(path) }
            .build()

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setSupportMultipleWindows(false)
            settings.setGeolocationEnabled(false)
            settings.textZoom = 100
            isHapticFeedbackEnabled = false
            setOnLongClickListener { true }
            isLongClickable = false
            addJavascriptInterface(ShellBridge(this@MainActivity), "KidsShell")
            webChromeClient = WebChromeClient() // shows alert()/confirm() in the parent area
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                    if (request.url.host == HOST) return loader.shouldInterceptRequest(request.url)
                    return blocked()
                }
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                    request.url.host != HOST
            }
        }
        setContentView(web)
        hideSystemBars()

        tts = TextToSpeech(this) { status ->
            ttsReady = status == TextToSpeech.SUCCESS
            if (ttsReady) tts?.language = Locale.US
        }

        UpdateWorker.onPackInstalled = { main.post { if (!isFinishing) reloadContent() } }
        reloadContent()
    }

    /** Picks the pack folder for this launch and (re)loads the page. */
    fun reloadContent() {
        val dir: File? = packs.dirForLaunch()
        contentHandler = if (dir != null) {
            WebViewAssetLoader.InternalStoragePathHandler(this, dir)
        } else {
            val assets = WebViewAssetLoader.AssetsPathHandler(this)
            WebViewAssetLoader.PathHandler { path -> assets.handle("web/$path") }
        }
        healthy = false
        main.removeCallbacks(healthTimeout)
        if (packs.isTrialRunning()) main.postDelayed(healthTimeout, HEALTH_TIMEOUT_MS)
        web.loadUrl("https://$HOST/app/index.html")
    }

    /** A trial pack that never draws its home screen is thrown away. */
    private val healthTimeout = Runnable {
        if (!healthy && packs.isTrialRunning()) {
            packs.rejectTrial()
            Toast.makeText(this, "New content did not start; going back.", Toast.LENGTH_LONG).show()
            reloadContent()
        }
    }

    fun onHealthy() {
        healthy = true
        main.removeCallbacks(healthTimeout)
        packs.markHealthy()
    }

    override fun onResume() {
        super.onResume()
        if (!prefs.unlocked) Kiosk.enter(this)
        hideSystemBars()
        applyCaps()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    // ---- volume and brightness limits set in the parent area
    fun applyCaps() {
        val audio = getSystemService(AudioManager::class.java)
        val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val cap = maxOf(1, max * prefs.volumeCap / 100)
        if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) > cap) {
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, cap, 0)
        }
        window.attributes = window.attributes.apply {
            screenBrightness = if (prefs.brightnessCap >= 100) {
                WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            } else {
                prefs.brightnessCap / 100f
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP && event.action == KeyEvent.ACTION_DOWN) {
            val audio = getSystemService(AudioManager::class.java)
            val cap = maxOf(1, audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) * prefs.volumeCap / 100)
            if (audio.getStreamVolume(AudioManager.STREAM_MUSIC) >= cap) return true
        }
        return super.dispatchKeyEvent(event)
    }

    // Back does nothing: the web app has its own home button.
    @Deprecated("Deprecated in Java")
    @SuppressLint("MissingSuperCall")
    override fun onBackPressed() = Unit

    // ---- speech (fallback when a recorded clip is missing)
    fun speak(text: String, rate: Float) = main.post {
        if (!ttsReady) return@post
        tts?.setSpeechRate(rate)
        tts?.setPitch(1.1f)
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "say")
    }

    fun stopSpeaking() = main.post { tts?.stop() }

    // ---- printable worksheets
    fun printPage() {
        val pm = getSystemService(Context.PRINT_SERVICE) as PrintManager
        val attrs = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build()
        pm.print("Tracing worksheet", web.createPrintDocumentAdapter("Tracing worksheet"), attrs)
    }

    override fun onDestroy() {
        UpdateWorker.onPackInstalled = null
        main.removeCallbacks(healthTimeout)
        tts?.shutdown()
        web.destroy()
        super.onDestroy()
    }

    private fun blocked() = WebResourceResponse("text/plain", "utf-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val HEALTH_TIMEOUT_MS = 20_000L
    }
}
