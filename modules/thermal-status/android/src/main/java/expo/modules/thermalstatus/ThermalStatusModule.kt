package expo.modules.thermalstatus

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Expo module for the device thermal status.
 *
 * ISOMORPHIC: matches iOS ThermalStatusModule method for method - the same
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
class ThermalStatusModule(
    // SAFETY: test seam - production resolves the context from appContext (Expo)
    private val injectedContext: Context? = null,
    internal val portFactory: (Context) -> ThermalStatusPortInterface = { context -> PowerManagerThermalStatusPort(context) },
    internal val headroomReaderFactory: (ThermalStatusPortInterface) -> ThermalHeadroomReader = { port -> ThermalHeadroomReader(port) },
) : Module() {
    private val context: Context
        get() = injectedContext
            ?: requireNotNull(appContext.reactContext) { "ThermalStatus module needs an application context" }

    private var port: ThermalStatusPortInterface? = null
    private var headroomReader: ThermalHeadroomReader? = null
    private val changeTracker = ThermalLevelChangeTracker()

    override fun definition() =
        ModuleDefinition {
            Name("ThermalStatus")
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
        }

    private fun start() {
        val createdPort = portFactory(context)
        port = createdPort
        headroomReader = headroomReaderFactory(createdPort)
        createdPort.addRawStatusListener { rawStatus -> onRawStatusChanged(rawStatus) }
    }

    private fun currentLevel(): Int {
        return ThermalLevelMapper.map(port?.currentRawStatus() ?: NOMINAL)
    }

    private fun headroom(): Double? {
        return headroomReader?.read()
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
