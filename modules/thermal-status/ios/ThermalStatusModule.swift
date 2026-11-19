import ExpoModulesCore

/**
 * Expo module for the device thermal status.
 *
 * ISOMORPHIC: matches Android ThermalStatusModule method for method - the same
 * wiring over the same isomorphic classes (port, ThermalLevelMapper,
 * ThermalLevelChangeTracker, ThermalHeadroomReader):
 * - getLevel: port.currentRawStatus through ThermalLevelMapper
 * - getHeadroom: ThermalHeadroomReader.read (0 = cool, 1.0 = SEVERE threshold,
 *   null = unknown -> estimated TypeScript-side)
 * - onThermalStatusLevelChanged {level}: raw status changes through
 *   ThermalLevelMapper + ThermalLevelChangeTracker (identical behavior and
 *   tests on both sides)
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; every behavior lives in the private methods below it.
 */
class ThermalStatusModule: Module {
    private static let LEVEL_CHANGED_EVENT = "onThermalStatusLevelChanged"
    private static let NOMINAL = 0

    private var port: ThermalStatusPortProtocol?
    private var headroomReader: ThermalHeadroomReader?
    private let changeTracker = ThermalLevelChangeTracker()

    override func definition() -> ModuleDefinition {
        Name("ThermalStatus")
        Events(Self.LEVEL_CHANGED_EVENT)

        OnCreate {
            self.start()
        }

        AsyncFunction("getLevel") {
            return self.currentLevel()
        }

        AsyncFunction("getHeadroom") {
            return self.headroom()
        }
    }

    private func start() {
        let createdPort = ProcessInfoThermalStatusPort()
        port = createdPort
        headroomReader = ThermalHeadroomReader(port: createdPort)
        createdPort.addRawStatusListener { [weak self] rawStatus in
            self?.onRawStatusChanged(rawStatus)
        }
    }

    private func currentLevel() -> Int {
        return ThermalLevelMapper.map(rawStatus: port?.currentRawStatus() ?? Self.NOMINAL)
    }

    private func headroom() -> Double? {
        return headroomReader?.read()
    }

    private func onRawStatusChanged(_ rawStatus: Int) {
        let level = ThermalLevelMapper.map(rawStatus: rawStatus)
        if changeTracker.isNewLevel(level) {
            sendEvent(Self.LEVEL_CHANGED_EVENT, ["level": level])
        }
    }
}
