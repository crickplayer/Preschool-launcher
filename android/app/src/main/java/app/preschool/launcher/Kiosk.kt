package app.preschool.launcher

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.app.admin.SystemUpdatePolicy
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.wifi.WifiManager
import android.os.UserManager
import android.util.Log

/**
 * Device-owner kiosk control. Works only after the one-time setup:
 *   adb shell dpm set-device-owner app.preschool.launcher/.AdminReceiver
 * Without device owner the app still runs, but as a normal app.
 */
object Kiosk {
    private const val TAG = "Kiosk"

    /** Turn Wi-Fi off while the child is using the tablet; UpdateWorker turns it on to update. */
    const val WIFI_OFF_IN_KIOSK = true

    private val RESTRICTIONS = listOf(
        UserManager.DISALLOW_SAFE_BOOT,
        UserManager.DISALLOW_ADD_USER,
    )

    fun admin(ctx: Context) = ComponentName(ctx, AdminReceiver::class.java)
    private fun dpm(ctx: Context) = ctx.getSystemService(DevicePolicyManager::class.java)
    fun isDeviceOwner(ctx: Context) = dpm(ctx).isDeviceOwnerApp(ctx.packageName)

    /** Sets the standing policies. Safe to call repeatedly. */
    fun applyPolicies(ctx: Context) {
        if (!isDeviceOwner(ctx)) return
        val dpm = dpm(ctx)
        val admin = admin(ctx)
        try {
            dpm.setLockTaskPackages(admin, arrayOf(ctx.packageName))
            // Power menu stays available so a grown-up can switch the tablet off.
            dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS)
            setHome(ctx, true)
            RESTRICTIONS.forEach { dpm.addUserRestriction(admin, it) }
            // Android system updates only between 1:00 and 5:00.
            dpm.setSystemUpdatePolicy(admin, SystemUpdatePolicy.createWindowedInstallPolicy(60, 300))
        } catch (e: Exception) {
            Log.w(TAG, "applyPolicies", e)
        }
    }

    private fun setHome(ctx: Context, ours: Boolean) {
        val dpm = dpm(ctx)
        val admin = admin(ctx)
        dpm.clearPackagePersistentPreferredActivities(admin, ctx.packageName)
        if (ours) {
            val filter = IntentFilter(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
                addCategory(Intent.CATEGORY_DEFAULT)
            }
            dpm.addPersistentPreferredActivity(admin, filter, ComponentName(ctx, MainActivity::class.java))
        }
    }

    /** Pins the app (lock task). Called from MainActivity.onResume unless a parent unlocked. */
    fun enter(activity: Activity) {
        val ctx = activity.applicationContext
        Prefs(ctx).unlocked = false
        if (!isDeviceOwner(ctx)) return
        try {
            applyPolicies(ctx)
            dpm(ctx).setStatusBarDisabled(admin(ctx), true)
            if (WIFI_OFF_IN_KIOSK) setWifi(ctx, false)
            if (dpm(ctx).isLockTaskPermitted(ctx.packageName)) activity.startLockTask()
        } catch (e: Exception) {
            Log.w(TAG, "enter", e)
        }
    }

    /** Parent unlock: leave lock task and open the normal Samsung home screen. Re-locks on screen off. */
    fun exit(activity: Activity) {
        val ctx = activity.applicationContext
        Prefs(ctx).unlocked = true
        try {
            activity.stopLockTask()
            if (isDeviceOwner(ctx)) {
                dpm(ctx).setStatusBarDisabled(admin(ctx), false)
                setHome(ctx, false)
                if (WIFI_OFF_IN_KIOSK) setWifi(ctx, true)
            }
        } catch (e: Exception) {
            Log.w(TAG, "exit", e)
        }
        openOtherHome(activity)
    }

    /** Called when the screen turns off: back to kid mode. */
    fun relock(ctx: Context) {
        val prefs = Prefs(ctx)
        if (!prefs.unlocked) return
        prefs.unlocked = false
        applyPolicies(ctx)
        ctx.startActivity(Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** Gives up device owner so the app can be uninstalled. Irreversible without adb. */
    fun release(activity: Activity) {
        val ctx = activity.applicationContext
        if (!isDeviceOwner(ctx)) return
        val dpm = dpm(ctx)
        val admin = admin(ctx)
        try {
            activity.stopLockTask()
            dpm.setStatusBarDisabled(admin, false)
            setHome(ctx, false)
            RESTRICTIONS.forEach { dpm.clearUserRestriction(admin, it) }
            dpm.setSystemUpdatePolicy(admin, null)
            dpm.setLockTaskPackages(admin, arrayOf())
            setWifi(ctx, true)
            Prefs(ctx).unlocked = true
            dpm.clearDeviceOwnerApp(ctx.packageName)
        } catch (e: Exception) {
            Log.w(TAG, "release", e)
        }
        openOtherHome(activity)
    }

    @Suppress("DEPRECATION")
    fun setWifi(ctx: Context, on: Boolean): Boolean = try {
        ctx.getSystemService(WifiManager::class.java).setWifiEnabled(on)
    } catch (e: Exception) { false }

    @Suppress("DEPRECATION")
    fun isWifiOn(ctx: Context) = ctx.getSystemService(WifiManager::class.java).isWifiEnabled

    private fun openOtherHome(activity: Activity) {
        val pm = activity.packageManager
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val other = pm.queryIntentActivities(home, 0)
            .firstOrNull { it.activityInfo.packageName != activity.packageName }
        val intent = if (other != null) {
            Intent(home).setClassName(other.activityInfo.packageName, other.activityInfo.name)
        } else {
            Intent(android.provider.Settings.ACTION_SETTINGS)
        }
        activity.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
