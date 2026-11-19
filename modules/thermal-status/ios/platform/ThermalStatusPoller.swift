import Foundation

/**
 * Reads the port's raw status every POLL_INTERVAL_MS and forwards each reading
 * to onRawStatus: iOS thermalState is pull-only, so this loop, used inside the
 * port, is what emulates the Android push listener. Mapping and change
 * detection happen outside (ThermalLevelMapper + ThermalLevelChangeTracker in
 * the module), mirroring the Android wiring.
 */
class ThermalStatusPoller {
    private let port: ThermalStatusPortProtocol
    private let timer: PollTimer
    private let onRawStatus: (Int) -> Void

    init(
        port: ThermalStatusPortProtocol,
        timer: PollTimer,
        onRawStatus: @escaping (Int) -> Void
    ) {
        self.port = port
        self.timer = timer
        self.onRawStatus = onRawStatus
    }

    func start() {
        timer.set(intervalMs: Self.POLL_INTERVAL_MS) { [weak self] in
            self?.tick()
        }
    }

    func stop() {
        timer.clear()
    }

    private func tick() {
        onRawStatus(port.currentRawStatus())
    }

    static let POLL_INTERVAL_MS = 2_000
}
