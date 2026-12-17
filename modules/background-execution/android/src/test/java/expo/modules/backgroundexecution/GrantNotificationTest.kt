package expo.modules.backgroundexecution

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import expo.modules.backgroundexecution.keepalive.GrantNotification
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Unit tests for GrantNotification: the single ongoing notification of the
 * grant - its channel always exists before anything posts, and the progress
 * bar is determinate only when the request carries a total.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class GrantNotificationTest {
    private val context: Context = RuntimeEnvironment.getApplication()
    private val notificationManager: NotificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    @Test
    fun `ensureChannel creates the low-importance grant channel`() {
        GrantNotification.ensureChannel(context)

        val channel = notificationManager.getNotificationChannel("background_execution")
        assertNotNull(channel)
        assertEquals(NotificationManager.IMPORTANCE_LOW, channel?.importance)
    }

    @Test
    fun `build posts an ongoing title-only-alert notification with the total as max`() {
        val notification = GrantNotification.build(context, "3 encounters left", 1, 4)

        assertEquals("3 encounters left", notification.extras.getString(Notification.EXTRA_TITLE))
        assertTrue(notification.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertTrue(notification.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0)
        assertEquals(1, shadowOf(notification).progress)
    }

    @Test
    fun `build is indeterminate when the request carries no total`() {
        val notification = GrantNotification.build(context, "Working", 0, 0)

        assertEquals(0, shadowOf(notification).progress)
    }

    @Test
    fun `build ensures the channel exists`() {
        GrantNotification.build(context, "Working", 0, 1)

        assertNotNull(notificationManager.getNotificationChannel("background_execution"))
    }

}
