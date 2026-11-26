package expo.modules.backgroundexecution.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import expo.modules.backgroundexecution.R

/**
 * GrantNotification - the single ongoing notification of the grant: the
 * localized title from TypeScript (the remaining encounters) and the units
 * progress bar. The channel always exists before anything posts.
 */
class GrantNotification private constructor() {
    companion object {
        const val NOTIFICATION_ID = 4243
        private const val CHANNEL_ID = "background_execution"

        fun ensureChannel(context: Context) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel =
                NotificationChannel(
                    CHANNEL_ID,
                    context.getString(R.string.notification_channel_name),
                    NotificationManager.IMPORTANCE_LOW,
                )
            manager.createNotificationChannel(channel)
        }

        fun build(context: Context, title: String, completedUnits: Int, totalUnits: Int): Notification {
            ensureChannel(context)
            val iconResource = context.applicationInfo.icon

            return Notification.Builder(context, CHANNEL_ID)
                .setContentTitle(title)
                .setSmallIcon(iconResource)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setProgress(totalUnits, completedUnits, totalUnits <= 0)
                .build()
        }
    }
}
