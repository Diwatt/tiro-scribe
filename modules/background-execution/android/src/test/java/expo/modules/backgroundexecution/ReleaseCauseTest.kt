package expo.modules.backgroundexecution

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Unit tests for the release cause and reason wire values: the exact strings
 * JavaScript sees in the released event payload. ISOMORPHIC: exact equivalent
 * of iOS ReleaseCauseTests and src/ReleaseCause.ts.
 */
class ReleaseCauseTest {
    @Test
    fun `causes carry the wire values of the shared contract`() {
        assertEquals("released_by_app", ReleaseCause.RELEASED_BY_APP)
        assertEquals("released_by_system", ReleaseCause.RELEASED_BY_SYSTEM)
    }

    @Test
    fun `reasons carry the wire values of the shared contract`() {
        assertEquals("queue_empty", ReleaseReason.QUEUE_EMPTY)
        assertEquals("timeout", ReleaseReason.TIMEOUT)
        assertEquals("stopped", ReleaseReason.STOPPED)
    }
}
