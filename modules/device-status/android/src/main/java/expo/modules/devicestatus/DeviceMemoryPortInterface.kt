package expo.modules.devicestatus

/**
 * Port over the platform memory APIs. ISOMORPHIC: matches iOS
 * DeviceMemoryPortProtocol method for method.
 *
 * - currentAvailableBytes: memory the process could still allocate, in bytes.
 * - currentTotalBytes: total device memory, in bytes.
 * - isLowRamDevice: whether the platform classifies the device as low-RAM
 *   (Android reports it; iOS estimates it from physical memory).
 */
interface DeviceMemoryPortInterface {
    fun currentAvailableBytes(): Long

    fun currentTotalBytes(): Long

    fun isLowRamDevice(): Boolean
}
