import Foundation

/**
 * ProcessInfo-backed port, the iOS implementation of the isomorphic
 * ThermalStatusPort surface. thermalState is pull-only, so the port emulates
 * the missing push: an internal ThermalStatusPoller reads the raw status every
 * POLL_INTERVAL_MS and notifies the registered listeners.
 */
class ProcessInfoThermalStatusPort: ThermalStatusPortProtocol {
    private var poller: ThermalStatusPoller?
    private var rawStatusListeners: [(Int) -> Void] = []

    init(timer: PollTimer = DispatchPollTimer()) {
        poller = ThermalStatusPoller(port: self, timer: timer) { [weak self] rawStatus in
            self?.notifyRawStatus(rawStatus)
        }
        poller?.start()
    }

    func currentRawStatus() -> Int {
        return ProcessInfo.processInfo.thermalState.rawValue
    }

    func currentRawHeadroom() -> Double {
        return Double.nan
    }

    func addRawStatusListener(_ listener: @escaping (Int) -> Void) {
        rawStatusListeners.append(listener)
    }

    func removeRawStatusListeners() {
        rawStatusListeners.removeAll()
        poller?.stop()
        poller = nil
    }

    private func notifyRawStatus(_ rawStatus: Int) {
        rawStatusListeners.forEach { listener in listener(rawStatus) }
    }
}
