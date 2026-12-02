package expo.modules.devicestatus

/**
 * Port over the platform memory APIs. ISOMORPHIC: matches iOS
 * DeviceMemoryPortProtocol method for method.
 *
 * - currentAvailableBytes: memory the process could still allocate, in bytes.
 * - currentTotalBytes: total device memory, in bytes.
 * - isLowRamDevice: whether the platform classifies the device as low-RAM
 *   (Android reports it; iOS estimates it from physical memory).
 * - isUnderMemoryPressure: whether the OS sits close to its low-memory
 *   killer line (Android: availMem within the safety margin of
 *   MemoryInfo.threshold; iOS: os_proc_available_memory within the jetsam
 *   margin). This is the runtime gate the budget waits on - never the RAM
 *   estimate of a step demand.
 */
interface DeviceMemoryPortInterface {
    fun currentAvailableBytes(): Long

    fun currentTotalBytes(): Long

    fun isLowRamDevice(): Boolean

    fun isUnderMemoryPressure(): Boolean
}
