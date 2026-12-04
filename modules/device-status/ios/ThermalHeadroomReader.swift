import Foundation

/**
 * Headroom reader over the isomorphic port. ISOMORPHIC: matches Android
 * ThermalHeadroomReader (ctor takes the port, read() returns the normalized
 * headroom or nil): the reader normalizes the port's raw answer and answers nil
 * when the platform cannot (NaN). IOS SPECIFICITY: the platform exposes no
 * headroom API, so the real port always answers NaN and read() always answers
 * nil - the TypeScript layer (ThermalStatus.create) then estimates the headroom
 * from the level and flags it unmeasured (isHeadroomMeasured false). The
 * reader never estimates from the raw status: an estimate taken for a
 * measurement would let the thermal rules trust a level-derived value. The
 * rate limiting stays Android only (PowerManager.getThermalHeadroom throttles
 * a too frequent caller): a NaN answer costs nothing to read here.
 */
class ThermalHeadroomReader {
    private let port: ThermalStatusPortProtocol

    init(port: ThermalStatusPortProtocol) {
        self.port = port
    }

    func read() -> Double? {
        let headroom = port.currentRawHeadroom()

        return headroom.isNaN ? nil : headroom
    }
}
