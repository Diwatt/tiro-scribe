package expo.modules.backgroundexecution

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Unit tests for PendingExecutionRequest: one request, one ending - the
 * settled gate fires nothing, a replaced request carries no stale deadline
 * from the previous one, and a real expiry fires the rejection exactly once.
 * ISOMORPHIC: exact equivalent of iOS PendingExecutionRequestTests.
 */
class PendingExecutionRequestTest {
    /** The fake scheduler: the armed runnable is kept, the cancelled one
     * drops out - the pending set is what the real handler would fire. */
    private class FakeScheduler : PendingExecutionRequest.Scheduler {
        val pending = mutableListOf<Runnable>()
        var cancellations = 0

        override fun post(delayMs: Long, runnable: Runnable) {
            pending.add(runnable)
        }

        override fun cancel(runnable: Runnable) {
            cancellations += 1
            pending.remove(runnable)
        }
    }

    @Test
    fun `the request is armed at construction`() {
        val scheduler = FakeScheduler()

        PendingExecutionRequest(scheduler, 10_000L) { }

        assertEquals(1, scheduler.pending.size)
    }

    @Test
    fun `confirmGranted settles the request and the deadline never fires`() {
        val scheduler = FakeScheduler()
        var expirations = 0
        val request = PendingExecutionRequest(scheduler, 10_000L) { expirations += 1 }

        request.confirmGranted()
        scheduler.pending.forEach { it.run() }

        assertEquals(0, scheduler.pending.size)
        assertEquals(1, scheduler.cancellations)
        assertEquals(0, expirations)
    }

    @Test
    fun `cancel settles the request and the deadline never fires`() {
        val scheduler = FakeScheduler()
        var expirations = 0
        val request = PendingExecutionRequest(scheduler, 10_000L) { expirations += 1 }

        request.cancel()
        scheduler.pending.forEach { it.run() }

        assertEquals(0, scheduler.pending.size)
        assertEquals(0, expirations)
    }

    @Test
    fun `a replaced request carries no stale deadline from the previous one`() {
        val scheduler = FakeScheduler()
        var expirations = 0

        // the first request settles: the system refused it
        val refused = PendingExecutionRequest(scheduler, 10_000L) { expirations += 1 }
        refused.cancel()

        // a second request arms a fresh deadline before the old one could have fired
        val second = PendingExecutionRequest(scheduler, 10_000L) { expirations += 1 }
        assertEquals(1, scheduler.pending.size)
        assertEquals(1, scheduler.cancellations)

        // the one deadline in flight is the fresh one: it fires exactly once
        second.confirmGranted()
        scheduler.pending.forEach { it.run() }
        assertEquals(0, expirations)
    }

    @Test
    fun `a real expiry fires the rejection exactly once`() {
        val scheduler = FakeScheduler()
        var expirations = 0
        val request = PendingExecutionRequest(scheduler, 10_000L) { expirations += 1 }

        scheduler.pending.forEach { it.run() } // the deadline fires
        request.confirmGranted() // settling after the expiry changes nothing
        scheduler.pending.forEach { it.run() } // a late fire settles nothing

        assertEquals(1, expirations)
    }
}
