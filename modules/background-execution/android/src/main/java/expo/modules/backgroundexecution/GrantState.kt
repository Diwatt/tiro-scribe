package expo.modules.backgroundexecution

/**
 * GrantState - the one channel between the keep-alive and the Expo module:
 * the keep-alive reports the grant flips and the module forwards them to
 * JavaScript. The release is emitted at most once per grant, whatever the
 * path (queue empty, system timeout, system stop) - one grant, one release.
 * A start failure is its own event: the service could not enter the
 * foreground, so no grant ever opened and the pending request learns it.
 * ISOMORPHIC: matches iOS GrantState and tests - the start failure has no
 * iOS counterpart, the submission refusal rides the request completion there.
 */
object GrantState {
    data class Release(val cause: String, val reason: String)

    interface Listener {
        fun onGranted()

        fun onReleased(release: Release)

        fun onStartFailed(message: String)
    }

    @Volatile
    var isGranted: Boolean = false
        private set

    private var listener: Listener? = null

    fun bind(listener: Listener?) {
        this.listener = listener
    }

    /** Unbinds only its own binding: a JS reload recreates the module and the
     * predecessor's teardown must not clear the new listener. */
    fun unbindIfBound(listener: Listener) {
        if (this.listener === listener) {
            this.listener = null
        }
    }

    /** Clears everything: no grant in flight, no listener. The unit tests
     * start from it - the grant state is a process-wide singleton. */
    fun reset() {
        listener = null
        isGranted = false
    }

    fun emitGranted() {
        isGranted = true
        listener?.onGranted()
    }

    fun emitReleased(cause: String, reason: String) {
        if (!isGranted) {
            return
        }
        isGranted = false
        listener?.onReleased(Release(cause, reason))
    }

    fun emitStartFailed(message: String) {
        listener?.onStartFailed(message)
    }
}
