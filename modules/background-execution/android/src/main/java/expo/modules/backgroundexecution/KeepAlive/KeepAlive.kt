package expo.modules.backgroundexecution.keepalive

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.PowerManager
import expo.modules.backgroundexecution.GrantState
import expo.modules.backgroundexecution.ReleaseCause
import expo.modules.backgroundexecution.ReleaseReason

/**
 * KeepAlive - the Android side of the grant: it pins the process to the
 * foreground and holds a partial wake lock so the pipeline keeps running
 * with the app hidden and the screen off, and reports the grant flips to
 * GrantState. The grant is granted only once startForeground succeeded: a
 * refused start reports the failure instead, and the pending request
 * learns it. onTimeout is the system media-processing deadline (API 35+);
 * onDestroy covers every other system stop with the neutral reason -
 * GrantState deduplicates, JavaScript sees exactly one released event per
 * grant.
 * ISOMORPHIC: matches iOS ContinuedProcessing method for method
 * (request, updateProgress, release, the grant flips through GrantState).
 */
class KeepAlive : Service() {
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        acquireWakeLock()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val title = intent?.getStringExtra(EXTRA_TITLE) ?: ""
        val totalUnits = intent?.getIntExtra(EXTRA_TOTAL_UNITS, 0) ?: 0
        try {
            startInForeground(GrantNotification.build(this, title, 0, totalUnits))
        } catch (error: Throwable) {
            GrantState.emitStartFailed(error.message ?: "the keep-alive could not enter the foreground")
            stopSelf()

            return START_NOT_STICKY
        }
        GrantState.emitGranted()

        return START_NOT_STICKY
    }

    override fun onTimeout(timeoutId: Int, fgsType: Int) {
        GrantState.emitReleased(ReleaseCause.RELEASED_BY_SYSTEM, ReleaseReason.TIMEOUT)
        stopSelf()
    }

    override fun onDestroy() {
        // Neutral: the system stopped the service without the deadline having
        // fired. A hand from the user or the app already emitted its own
        // release - GrantState never emits twice.
        GrantState.emitReleased(ReleaseCause.RELEASED_BY_SYSTEM, ReleaseReason.STOPPED)
        releaseWakeLock()
        super.onDestroy()
    }

    private fun acquireWakeLock() {
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock =
            powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tiro-scribe:BackgroundExecution").apply {
                acquire()
            }
    }

    private fun releaseWakeLock() {
        wakeLock?.release()
        wakeLock = null
    }

    private fun startInForeground(notification: android.app.Notification) {
        // A refused POST_NOTIFICATIONS never fails this call: the notification
        // is silently hidden and the grant stays granted, by design.
        val serviceType = ForegroundServiceTypePolicy.serviceTypeFor(android.os.Build.VERSION.SDK_INT)
        if (serviceType == ForegroundServiceTypePolicy.NO_TYPE) {
            startForeground(GrantNotification.NOTIFICATION_ID, notification)
        } else {
            startForeground(GrantNotification.NOTIFICATION_ID, notification, serviceType)
        }
    }

    companion object {
        const val EXTRA_TITLE = "title"
        const val EXTRA_TOTAL_UNITS = "totalUnits"

        fun startIntent(context: Context, title: String, totalUnits: Int): Intent =
            Intent(context, KeepAlive::class.java)
                .putExtra(EXTRA_TITLE, title)
                .putExtra(EXTRA_TOTAL_UNITS, totalUnits)
    }
}
