package expo.modules.devicestatus

/**
 * Port over the platform thermal APIs. ISOMORPHIC: matches iOS
 * ThermalStatusPortProtocol method for method.
 *
 * - currentRawStatus: the raw platform status BEFORE ThermalLevelMapper mapping
 *   (Android: the PowerManager codes, which are the level codes themselves).
 * - currentRawHeadroom: the raw platform headroom, NaN when the platform
 *   cannot answer.
 * - addRawStatusListener: push notification of raw status changes; listeners
 *   live for the module's lifetime (both platform sources outlive the app).
 *   iOS emulates the missing push by polling inside its port.
 * - removeRawStatusListeners: detaches every listener from its platform
 *   source - the module calls it at teardown, because both sources outlive
 *   the Expo context and a late callback would hit an already destroyed
 *   module registry (FATAL IllegalArgumentException).
 */
interface ThermalStatusPortInterface {
    fun currentRawStatus(): Int

    fun currentRawHeadroom(): Double

    fun addRawStatusListener(listener: (Int) -> Unit)

    fun removeRawStatusListeners()
}
