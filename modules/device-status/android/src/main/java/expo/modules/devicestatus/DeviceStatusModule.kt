package expo.modules.devicestatus

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Expo module for the device thermal status and memory signals.
 *
 * ISOMORPHIC: matches iOS DeviceStatusModule method for method - the same
 * wiring over the same isomorphic classes (thermal port, ThermalLevelMapper,
 * ThermalLevelChangeTracker, ThermalHeadroomReader, memory port):
 * - getLevel: port.currentRawStatus through ThermalLevelMapper
 * - getHeadroom: ThermalHeadroomReader.read (0 = cool, 1.0 = SEVERE threshold,
 *   null = unknown -> estimated TypeScript-side)
 * - getMemory: memory port (availableBytes, totalBytes, isLowRamDevice)
 * - onThermalStatusLevelChanged {level}: raw status changes through
 *   ThermalLevelMapper + ThermalLevelChangeTracker (identical behavior and
 *   tests on both sides)
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; every behavior lives in the private methods below it.
 */
class DeviceStatusModule(
    // SAFETY: test seam - production resolves the context from appContext (Expo)
    private val injectedContext: Context? = null,
    internal val portFactory: (Context) -> ThermalStatusPortInterface = { context -> PowerManagerThermalStatusPort(context) },
    internal val headroomReaderFactory: (ThermalStatusPortInterface) -> ThermalHeadroomReader = { port -> ThermalHeadroomReader(port) },
    internal val memoryPortFactory: (Context) -> DeviceMemoryPortInterface = { context -> ActivityManagerDeviceMemoryPort(context) },
) : Module() {
    private val context: Context
        get() = injectedContext
            ?: requireNotNull(appContext.reactContext) { "ThermalStatus module needs an application context" }

    private var port: ThermalStatusPortInterface? = null
    private var headroomReader: ThermalHeadroomReader? = null
    private var memoryPort: DeviceMemoryPortInterface? = null
    private val changeTracker = ThermalLevelChangeTracker()

    override fun definition() =
        ModuleDefinition {
            Name("DeviceStatus")
            Events(LEVEL_CHANGED_EVENT)

            OnCreate {
                start()
            }

            AsyncFunction("getLevel") {
                currentLevel()
            }

            AsyncFunction("getHeadroom") {
                headroom()
            }

            AsyncFunction("getMemory") {
                memory()
            }
        }

    private fun start() {
        val createdPort = portFactory(context)
        port = createdPort
        headroomReader = headroomReaderFactory(createdPort)
        memoryPort = memoryPortFactory(context)
        createdPort.addRawStatusListener { rawStatus -> onRawStatusChanged(rawStatus) }
    }

    private fun currentLevel(): Int {
        return ThermalLevelMapper.map(port?.currentRawStatus() ?: NOMINAL)
    }

    private fun headroom(): Double? {
        return headroomReader?.read()
    }

    private fun memory(): Map<String, Any> {
        val port = requireNotNull(memoryPort) { "DeviceStatus module has no memory port" }

        return mapOf(
            "availableBytes" to port.currentAvailableBytes(),
            "totalBytes" to port.currentTotalBytes(),
            "isLowRamDevice" to port.isLowRamDevice(),
        )
    }

    private fun onRawStatusChanged(rawStatus: Int) {
        val level = ThermalLevelMapper.map(rawStatus)
        if (changeTracker.isNewLevel(level)) {
            sendEvent(LEVEL_CHANGED_EVENT, mapOf("level" to level))
        }
    }

    companion object {
        const val LEVEL_CHANGED_EVENT = "onThermalStatusLevelChanged"
        const val NOMINAL = 0
    }
}
