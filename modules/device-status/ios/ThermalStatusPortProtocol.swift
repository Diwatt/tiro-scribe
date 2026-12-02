import Foundation

/**
 * Port over the platform thermal APIs. ISOMORPHIC: matches Android
 * ThermalStatusPortInterface method for method.
 *
 * - currentRawStatus: the raw platform status BEFORE ThermalLevelMapper mapping
 *   (iOS: the ProcessInfo.ThermalState rawValue, 0 nominal, 1 fair,
 *   2 serious, 3 critical).
 * - currentRawHeadroom: the raw platform headroom, NaN when the platform
 *   cannot answer (iOS has no headroom API).
 * - addRawStatusListener: push notification of raw status changes; listeners
 *   live for the module's lifetime (both platform sources outlive the app).
 *   IOS SPECIFICITY: thermalState is pull-only, so the port emulates the push
 *   by polling internally through ThermalStatusPoller.
 * - removeRawStatusListeners: detaches every listener and stops the poller -
 *   the module calls it at teardown, because a late callback would hit an
 *   already destroyed Expo module registry.
 */
protocol ThermalStatusPortProtocol {
    func currentRawStatus() -> Int

    func currentRawHeadroom() -> Double

    func addRawStatusListener(_ listener: @escaping (Int) -> Void)

    func removeRawStatusListeners()
}
