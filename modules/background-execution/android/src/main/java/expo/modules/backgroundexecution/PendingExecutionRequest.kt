package expo.modules.backgroundexecution

/**
 * PendingExecutionRequest - the execution request while it has no answer from
 * the system: armed with a deadline at construction, settled exactly once.
 * The system confirming the grant settles it silently (it becomes an
 * ExecutionGrant), the module settling it another way cancels the deadline,
 * and a real expiry fires the rejection once - a settled or replaced request
 * can never reject the next one, because the exact armed instance is the one
 * the scheduler takes back out. The scheduler is injected: the module passes
 * the main handler, the tests pass a fake.
 * ISOMORPHIC: matches iOS PendingExecutionRequest.
 */
class PendingExecutionRequest(
    private val scheduler: Scheduler,
    deadlineMs: Long,
    onExpired: () -> Unit,
) {
    /** The posting surface of the deadline: Handler for the module, a fake
     * for the tests. */
    interface Scheduler {
        fun post(delayMs: Long, runnable: Runnable)

        fun cancel(runnable: Runnable)
    }

    private val expiredRunnable = Runnable {
        if (!isSettled) {
            onExpired()
        }
    }
    private var isSettled = false

    init {
        scheduler.post(deadlineMs, expiredRunnable)
    }

    /** The system confirmed the grant: the request becomes an ExecutionGrant,
     * the deadline dies without firing. */
    fun confirmGranted() {
        settle()
    }

    /** The request ends without an agreement (service or submission failure):
     * the deadline dies without firing. */
    fun cancel() {
        settle()
    }

    private fun settle() {
        if (isSettled) {
            return
        }
        isSettled = true
        scheduler.cancel(expiredRunnable)
    }
}
