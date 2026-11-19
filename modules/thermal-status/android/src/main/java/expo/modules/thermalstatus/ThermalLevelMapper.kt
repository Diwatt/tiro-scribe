package expo.modules.thermalstatus

/**
 * Maps the raw platform status onto the shared thermal level codes (0 Nominal
 * .. 5 Shutdown, the values of the TypeScript ThermalStatusLevel enum).
 * ISOMORPHIC: same signature as iOS ThermalLevelMapper.map. ANDROID
 * SPECIFICITY: the raw status is the PowerManager.THERMAL_STATUS_* code
 * (0 NONE .. 5 SHUTDOWN), which IS the level code, so the mapping is the
 * identity - Android carries all six levels.
 */
class ThermalLevelMapper {
    companion object {
        fun map(rawStatus: Int): Int {
            return rawStatus
        }
    }
}
