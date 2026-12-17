package expo.modules.backgroundexecution

import android.app.Service
import android.content.Context
import android.os.PowerManager
import expo.modules.backgroundexecution.keepalive.KeepAlive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * Unit tests for KeepAlive: entering the foreground is what grants, the
 * system timeout and any other system stop each release exactly once, and
 * the wake lock follows the service lifecycle.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KeepAliveTest {
    private class RecordingListener : GrantState.Listener {
        val grants = mutableListOf<Int>()
        val releases = mutableListOf<GrantState.Release>()
        val startFailures = mutableListOf<String>()

        override fun onGranted() {
            grants.add(grants.size + 1)
        }

        override fun onReleased(release: GrantState.Release) {
            releases.add(release)
        }

        override fun onStartFailed(message: String) {
            startFailures.add(message)
        }
    }

    private val context: Context = RuntimeEnvironment.getApplication()
    private val listener = RecordingListener()

    @Before
    fun resetGrantState() {
        GrantState.reset()
        GrantState.bind(listener)
    }

    @Test
    fun `startIntent carries the title and total units extras`() {
        val intent = KeepAlive.startIntent(context, "3 encounters left", 7)

        assertEquals("3 encounters left", intent.getStringExtra(KeepAlive.EXTRA_TITLE))
        assertEquals(7, intent.getIntExtra(KeepAlive.EXTRA_TOTAL_UNITS, -1))
    }

    @Test
    fun `starting in the foreground grants and holds the wake lock`() {
        val service = Robolectric.buildService(KeepAlive::class.java).create().get()

        val result = service.onStartCommand(
            KeepAlive.startIntent(context, "3 encounters left", 3),
            0,
            1,
        )

        assertEquals(Service.START_NOT_STICKY, result)
        assertTrue(GrantState.isGranted)
        assertEquals(1, listener.grants.size)
        assertEquals(0, listener.startFailures.size)
        assertTrue(wakeLockOf(service)?.isHeld == true)
    }

    @Test
    fun `the system timeout releases with the timeout reason and stops the service`() {
        val service = Robolectric.buildService(KeepAlive::class.java).create().get()
        service.onStartCommand(KeepAlive.startIntent(context, "Working", 1), 0, 1)

        service.onTimeout(0, 0)

        assertFalse(GrantState.isGranted)
        assertEquals(
            listOf(GrantState.Release(ReleaseCause.RELEASED_BY_SYSTEM, ReleaseReason.TIMEOUT)),
            listener.releases,
        )
        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @Test
    fun `destroy without timeout releases with the stopped reason exactly once`() {
        val service = Robolectric.buildService(KeepAlive::class.java).create().get()
        service.onStartCommand(KeepAlive.startIntent(context, "Working", 1), 0, 1)

        service.onDestroy()
        service.onDestroy()

        assertFalse(GrantState.isGranted)
        assertEquals(
            listOf(GrantState.Release(ReleaseCause.RELEASED_BY_SYSTEM, ReleaseReason.STOPPED)),
            listener.releases,
        )
    }

    @Test
    fun `the wake lock is released on destroy`() {
        val service = Robolectric.buildService(KeepAlive::class.java).create().get()

        service.onDestroy()

        assertNull(wakeLockOf(service))
    }

    // The held wake lock is private KeepAlive state; read it back reflectively.
    private fun wakeLockOf(service: KeepAlive): PowerManager.WakeLock? {
        val field = KeepAlive::class.java.getDeclaredField("wakeLock")
        field.isAccessible = true

        return field.get(service) as PowerManager.WakeLock?
    }
}
