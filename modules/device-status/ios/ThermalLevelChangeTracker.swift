import Foundation

/**
 * Remembers the last level seen and tells whether a newly read level is new:
 * false for the first reading (the baseline is primed, nothing has been
 * emitted yet) and for repeats, true for every real change. The caller emits
 * the level itself when the answer is true.
 *
 * ISOMORPHIC: matches Android ThermalLevelChangeTracker; both modules bridge
 * their platform source (Android PowerManager push listener, iOS poller)
 * through this tracker, so the change-event behavior is identical and
 * identically tested on both sides.
 */
class ThermalLevelChangeTracker {
    private var lastSeenLevel: Int?

    func isNewLevel(_ level: Int) -> Bool {
        if lastSeenLevel == nil {
            lastSeenLevel = level
            return false
        }
        if level == lastSeenLevel {
            return false
        }

        lastSeenLevel = level

        return true
    }
}
