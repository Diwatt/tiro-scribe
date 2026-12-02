import ExpoModulesCore

/**
 * Expo module for the device thermal status and memory signals.
 *
 * ISOMORPHIC: matches Android DeviceStatusModule method for method - the same
 * wiring over the same isomorphic classes (thermal port, ThermalLevelMapper,
 * ThermalLevelChangeTracker, ThermalHeadroomReader, memory port):
 * - getLevel: port.currentRawStatus through ThermalLevelMapper
 * - getHeadroom: ThermalHeadroomReader.read (0 = cool, 1.0 = SEVERE threshold,
 *   null = unknown -> estimated TypeScript-side)
 * - getMemory: memory port (availableBytes, totalBytes, isLowRamDevice,
 *   isUnderMemoryPressure)
 * - onThermalStatusLevelChanged {level}: raw status changes through
 *   ThermalLevelMapper + ThermalLevelChangeTracker (identical behavior and
 *   tests on both sides)
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; every behavior lives in the private methods below it.
 */
public class DeviceStatusModule: Module {
    private static let LEVEL_CHANGED_EVENT = "onThermalStatusLevelChanged"
    private static let NOMINAL = 0

    private var port: ThermalStatusPortProtocol?
    private var headroomReader: ThermalHeadroomReader?
    private var memoryPort: DeviceMemoryPortProtocol?
    private let changeTracker = ThermalLevelChangeTracker()

    public func definition() -> ModuleDefinition {
        Name("DeviceStatus")
        Events(Self.LEVEL_CHANGED_EVENT)

        OnCreate {
            self.start()
        }

        OnDestroy {
            self.stop()
        }

        AsyncFunction("getLevel") {
            return self.currentLevel()
        }

        AsyncFunction("getHeadroom") {
            return self.headroom()
        }

        AsyncFunction("getMemory") {
            return try self.memory()
        }
    }

    private func start() {
        let createdPort = ProcessInfoThermalStatusPort()
        port = createdPort
        headroomReader = ThermalHeadroomReader(port: createdPort)
        memoryPort = OsProcDeviceMemoryPort()
        createdPort.addRawStatusListener { [weak self] rawStatus in
            self?.onRawStatusChanged(rawStatus)
        }
    }

    private func stop() {
        port?.removeRawStatusListeners()
        port = nil
        headroomReader = nil
        memoryPort = nil
    }

    private func currentLevel() -> Int {
        return ThermalLevelMapper.map(rawStatus: port?.currentRawStatus() ?? Self.NOMINAL)
    }

    private func headroom() -> Double? {
        return headroomReader?.read()
    }

    private func memory() throws -> [String: Any] {
        guard let port = memoryPort else {
            throw NSError(
                domain: "DeviceStatus",
                code: 1,
                userInfo: [NSLocalizedDescriptionKey: "DeviceStatus module has no memory port"]
            )
        }

        return [
            "availableBytes": port.currentAvailableBytes(),
            "totalBytes": port.currentTotalBytes(),
            "isLowRamDevice": port.isLowRamDevice(),
            "isUnderMemoryPressure": port.isUnderMemoryPressure(),
        ]
    }

    private func onRawStatusChanged(_ rawStatus: Int) {
        // SAFETY: a platform callback can fire while the Expo context is
        // already torn down (empty module registry) - the detached port is
        // the emission guard.
        guard port != nil else {
            return
        }
        let level = ThermalLevelMapper.map(rawStatus: rawStatus)
        if changeTracker.isNewLevel(level) {
            sendEvent(Self.LEVEL_CHANGED_EVENT, ["level": level])
        }
    }
}
