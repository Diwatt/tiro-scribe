package expo.modules.backgroundexecution

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Unit tests for GrantState: one grant, one release - the release flip is
 * emitted exactly once per grant, whatever the paths that trigger it, and a
 * start failure is its own event. ISOMORPHIC: exact equivalent of iOS
 * GrantStateTests - the start failure has no iOS counterpart.
 */
class GrantStateTest {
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

    @Before
    fun resetGrantState() {
        GrantState.reset()
    }

    @Test
    fun `granted flips the state and reaches the listener`() {
        val listener = RecordingListener()
        GrantState.bind(listener)

        GrantState.emitGranted()

        assertTrue(GrantState.isGranted)
        assertEquals(1, listener.grants.size)
    }

    @Test
    fun `released without a grant emits nothing`() {
        val listener = RecordingListener()
        GrantState.bind(listener)

        GrantState.emitReleased(ReleaseCause.RELEASED_BY_APP, ReleaseReason.QUEUE_EMPTY)

        assertFalse(GrantState.isGranted)
        assertEquals(0, listener.releases.size)
    }

    @Test
    fun `the first release wins and every later one is dropped`() {
        val listener = RecordingListener()
        GrantState.bind(listener)
        GrantState.emitGranted()

        GrantState.emitReleased(ReleaseCause.RELEASED_BY_SYSTEM, ReleaseReason.TIMEOUT)
        GrantState.emitReleased(ReleaseCause.RELEASED_BY_APP, ReleaseReason.QUEUE_EMPTY)

        assertFalse(GrantState.isGranted)
        assertEquals(1, listener.releases.size)
        assertEquals(ReleaseCause.RELEASED_BY_SYSTEM, listener.releases[0].cause)
        assertEquals(ReleaseReason.TIMEOUT, listener.releases[0].reason)
    }

    @Test
    fun `the neutral stop reason is the one the system stop carries`() {
        val listener = RecordingListener()
        GrantState.bind(listener)
        GrantState.emitGranted()

        GrantState.emitReleased(ReleaseCause.RELEASED_BY_SYSTEM, ReleaseReason.STOPPED)

        assertEquals(1, listener.releases.size)
        assertEquals(ReleaseReason.STOPPED, listener.releases[0].reason)
    }

    @Test
    fun `a start failure reaches the listener without flipping the grant`() {
        val listener = RecordingListener()
        GrantState.bind(listener)

        GrantState.emitStartFailed("foreground start refused")

        assertFalse(GrantState.isGranted)
        assertEquals(0, listener.grants.size)
        assertEquals(1, listener.startFailures.size)
        assertEquals("foreground start refused", listener.startFailures[0])
    }

    @Test
    fun `a second grant after a released one is granted again`() {
        val listener = RecordingListener()
        GrantState.bind(listener)
        GrantState.emitGranted()
        GrantState.emitReleased(ReleaseCause.RELEASED_BY_APP, ReleaseReason.QUEUE_EMPTY)

        GrantState.emitGranted()

        assertTrue(GrantState.isGranted)
        assertEquals(2, listener.grants.size)
    }

    @Test
    fun `unbindIfBound clears its own binding`() {
        val listener = RecordingListener()
        GrantState.bind(listener)

        GrantState.unbindIfBound(listener)

        GrantState.emitGranted()
        assertEquals(0, listener.grants.size)
    }

    @Test
    fun `unbindIfBound keeps the binding of another listener`() {
        val boundListener = RecordingListener()
        val tornDownListener = RecordingListener()
        GrantState.bind(boundListener)

        GrantState.unbindIfBound(tornDownListener)

        GrantState.emitGranted()
        assertEquals(1, boundListener.grants.size)
    }
}
