import Foundation

/**
 * Maps the raw platform status onto the shared thermal level codes (0 Nominal
 * .. 5 Shutdown, the values of the TypeScript ThermalStatusLevel enum).
 * ISOMORPHIC: same signature as Android ThermalLevelMapper.map. IOS
 * SPECIFICITY: the raw status is the ProcessInfo.ThermalState rawValue, so the
 * mapping is real - iOS has no Severe (3) and no Shutdown (5) state; critical
 * means shutdown imminent and maps onto Critical (4).
 */
class ThermalLevelMapper {
    static func map(rawStatus: Int) -> Int {
        switch rawStatus {
        case ProcessInfo.ThermalState.nominal.rawValue:
            return 0
        case ProcessInfo.ThermalState.fair.rawValue:
            return 1
        case ProcessInfo.ThermalState.serious.rawValue:
            return 2
        case ProcessInfo.ThermalState.critical.rawValue:
            return 4
        default:
            return 4
        }
    }
}
