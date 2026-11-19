import Foundation

/**
 * Headroom reader over the isomorphic port. ISOMORPHIC: matches Android
 * ThermalHeadroomReader (ctor takes the port, read() returns the normalized
 * headroom or null). IOS SPECIFICITY: the platform exposes no headroom API, so
 * the value is estimated from the raw status through HEADROOM_BY_RAW_STATUS -
 * never null. Keep the values in sync with ThermalStatus.HEADROOM_BY_LEVEL in
 * the TypeScript layer (same severities, same estimates).
 */
class ThermalHeadroomReader {
    private let port: ThermalStatusPortProtocol

    init(port: ThermalStatusPortProtocol) {
        self.port = port
    }

    func read() -> Double? {
        switch port.currentRawStatus() {
        case ProcessInfo.ThermalState.nominal.rawValue:
            return 0.0
        case ProcessInfo.ThermalState.fair.rawValue:
            return 0.4
        case ProcessInfo.ThermalState.serious.rawValue:
            return 0.7
        default:
            return 1.0
        }
    }
}
