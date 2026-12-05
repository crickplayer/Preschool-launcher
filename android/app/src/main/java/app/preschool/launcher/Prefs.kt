package app.preschool.launcher

import android.content.Context
import android.content.SharedPreferences

/** Small typed wrapper over the shell's own settings (separate from the web app's localStorage). */
class Prefs(context: Context) {
    private val p: SharedPreferences = context.getSharedPreferences("shell", Context.MODE_PRIVATE)

    /** "auto" = nightly while charging, "ask" = only when a parent taps Check now, "off". */
    var updateMode: String
        get() = p.getString("updateMode", "auto") ?: "auto"
        set(v) = p.edit().putString("updateMode", v).apply()

    var volumeCap: Int
        get() = p.getInt("volumeCap", 70)
        set(v) = p.edit().putInt("volumeCap", v.coerceIn(10, 100)).apply()

    var brightnessCap: Int
        get() = p.getInt("brightnessCap", 80)
        set(v) = p.edit().putInt("brightnessCap", v.coerceIn(20, 100)).apply()

    /** Human-readable result of the last update check, shown in the parent area. */
    var lastUpdate: String
        get() = p.getString("lastUpdate", "") ?: ""
        set(v) = p.edit().putString("lastUpdate", v).apply()

    /** True while a parent has unlocked the tablet; cleared when the screen turns off. */
    var unlocked: Boolean
        get() = p.getBoolean("unlocked", false)
        set(v) = p.edit().putBoolean("unlocked", v).apply()

    // ---- content pack slots (see PackStore)
    var activeSlot: String?
        get() = p.getString("activeSlot", null)
        set(v) = p.edit().putString("activeSlot", v).commit().let { }
    var previousSlot: String?
        get() = p.getString("previousSlot", null)
        set(v) = p.edit().putString("previousSlot", v).commit().let { }
    var trialSlot: String?
        get() = p.getString("trialSlot", null)
        set(v) = p.edit().putString("trialSlot", v).commit().let { }
    var trialLaunches: Int
        get() = p.getInt("trialLaunches", 0)
        set(v) = p.edit().putInt("trialLaunches", v).commit().let { }
    var badPackVersions: Set<Int>
        get() = (p.getStringSet("badPacks", emptySet()) ?: emptySet()).mapNotNull { it.toIntOrNull() }.toSet()
        set(v) = p.edit().putStringSet("badPacks", v.map { it.toString() }.toSet()).commit().let { }
}
