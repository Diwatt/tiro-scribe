package expo.modules.thermalstatus

/**
 * Remembers the last level seen and tells whether a newly read level is new:
 * false for the first reading (the baseline is primed, nothing has been
 * emitted yet) and for repeats, true for every real change. The caller emits
 * the level itself when the answer is true.
 *
 * ISOMORPHIC: matches iOS ThermalLevelChangeTracker; both modules bridge their
 * platform source (Android PowerManager push listener, iOS poller) through
 * this tracker, so the change-event behavior is identical and identically
 * tested on both sides.
 */
class ThermalLevelChangeTracker {
    private var lastSeenLevel: Int? = null

    fun isNewLevel(level: Int): Boolean {
        val last = lastSeenLevel
        if (last == null) {
            lastSeenLevel = level
            return false
        }
        if (level == last) {
            return false
        }

        lastSeenLevel = level

        return true
    }
}
