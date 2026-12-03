import Foundation
@testable import DeviceStatus

final class FakeThermalStatusPort: ThermalStatusPortProtocol {
    var rawStatus: Int

    private var rawStatusListeners: [(Int) -> Void] = []

    init(rawStatus: Int) {
        self.rawStatus = rawStatus
    }

    func currentRawStatus() -> Int {
        return rawStatus
    }

    func currentRawHeadroom() -> Double {
        return Double.nan
    }

    func addRawStatusListener(_ listener: @escaping (Int) -> Void) {
        rawStatusListeners.append(listener)
    }

    func removeRawStatusListeners() {
        rawStatusListeners.removeAll()
    }

    func emitRawStatus(_ rawStatus: Int) {
        rawStatusListeners.forEach { listener in listener(rawStatus) }
    }
}

final class FakePollTimer: PollTimer {
    private(set) var setIntervalMs: Int?
    private var onTick: (() -> Void)?

    func set(intervalMs: Int, onTick: @escaping () -> Void) {
        setIntervalMs = intervalMs
        self.onTick = onTick
    }

    func clear() {
        setIntervalMs = nil
        onTick = nil
    }

    func fireTick() {
        onTick?()
    }
}
