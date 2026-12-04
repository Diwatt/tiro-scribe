import Foundation
@testable import DeviceStatus

final class FakeThermalStatusPort: ThermalStatusPortProtocol {
    var rawStatus: Int
    var rawHeadroom: Double

    private var rawStatusListeners: [(Int) -> Void] = []

    init(rawStatus: Int, rawHeadroom: Double = Double.nan) {
        self.rawStatus = rawStatus
        self.rawHeadroom = rawHeadroom
    }

    func currentRawStatus() -> Int {
        return rawStatus
    }

    func currentRawHeadroom() -> Double {
        return rawHeadroom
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
