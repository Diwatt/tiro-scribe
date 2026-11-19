package expo.modules.thermalstatus

import android.os.SystemClock

/**
 * Headroom reader over the isomorphic port. ISOMORPHIC: matches iOS
 * ThermalHeadroomReader (ctor takes the port, read() returns the normalized
 * headroom or null). ANDROID SPECIFICITY: the value is measured through
 * PowerManager.getThermalHeadroom, which returns NaN when queried too often,
 * so at most one call per HEADROOM_MIN_CALL_INTERVAL_MS reaches the port and a
 * NaN answer is normalized to null (unknown). The nowMs parameter is the
 * injectable monotonic time base for the rate limit (defaults to
 * SystemClock.elapsedRealtime - monotonic since boot, unaffected by wall clock
 * changes), a functional test seam, not part of the shared surface.
 *
 * https://developer.android.com/reference/android/os/PowerManager#getThermalHeadroom(int)
 */
class ThermalHeadroomReader(
    private val port: ThermalStatusPortInterface,
    private val nowMs: () -> Long = { SystemClock.elapsedRealtime() },
) {
    private var lastReadMs: Long? = null
    private var lastHeadroom: Double? = null

    fun read(): Double? {
        val now = nowMs()
        val last = lastReadMs
        if (last != null && now - last < HEADROOM_MIN_CALL_INTERVAL_MS) {
            return lastHeadroom
        }

        lastReadMs = now
        val headroom = port.currentRawHeadroom()
        lastHeadroom = if (headroom.isNaN()) null else headroom

        return lastHeadroom
    }

    companion object {
        const val HEADROOM_MIN_CALL_INTERVAL_MS = 1_000L
    }
}
