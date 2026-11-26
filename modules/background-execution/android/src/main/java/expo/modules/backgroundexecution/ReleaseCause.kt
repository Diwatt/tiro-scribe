package expo.modules.backgroundexecution

/** The release causes JavaScript sees: the app handed the grant back, or the
 * system took it (deadline on API 35+, or a system stop). */
class ReleaseCause private constructor() {
    companion object {
        const val RELEASED_BY_APP = "released_by_app"
        const val RELEASED_BY_SYSTEM = "released_by_system"
    }
}

/** The reason behind a release cause: queue empty for the app path, the
 * media-processing timeout, or a neutral stop - the system stopped the
 * service without the deadline, and nothing proves a user hand. */
class ReleaseReason private constructor() {
    companion object {
        const val QUEUE_EMPTY = "queue_empty"
        const val TIMEOUT = "timeout"
        const val STOPPED = "stopped"
    }
}
