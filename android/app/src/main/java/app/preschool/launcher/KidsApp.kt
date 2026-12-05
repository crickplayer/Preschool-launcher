package app.preschool.launcher

import android.app.Application
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter

class KidsApp : Application() {
    override fun onCreate() {
        super.onCreate()
        UpdateWorker.schedule(this)
        // When a parent unlocked the tablet, turning the screen off returns it to kid mode.
        registerReceiver(object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) = Kiosk.relock(context)
        }, IntentFilter(Intent.ACTION_SCREEN_OFF))
    }
}
