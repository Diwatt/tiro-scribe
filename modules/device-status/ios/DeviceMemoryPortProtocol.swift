import Foundation

/**
 * Port over the platform memory APIs. ISOMORPHIC: matches Android
 * DeviceMemoryPortInterface method for method.
 *
 * - currentAvailableBytes: memory the process could still allocate, in bytes.
 * - currentTotalBytes: total device memory, in bytes.
 * - isLowRamDevice: whether the platform classifies the device as low-RAM
 *   (Android reports it; iOS estimates it from physical memory).
 * - isUnderMemoryPressure: whether the OS sits close to its jetsam line
 *   (os_proc_available_memory within the fixed safety margin). This is the
 *   runtime gate the budget waits on - never the RAM estimate of a step
 *   demand.
 */
protocol DeviceMemoryPortProtocol {
    func currentAvailableBytes() -> Int64

    func currentTotalBytes() -> Int64

    func isLowRamDevice() -> Bool

    func isUnderMemoryPressure() -> Bool
}
