import Darwin
import Foundation

/**
 * os_proc_available_memory / ProcessInfo-backed port, the iOS implementation
 * of the isomorphic DeviceMemoryPort surface. IOS SPECIFICITY: the platform
 * exposes no low-RAM flag, so isLowRamDevice is estimated from physical
 * memory against LOW_RAM_PHYSICAL_MEMORY_LIMIT_BYTES - an estimate to be
 * calibrated on device.
 *
 * https://developer.apple.com/documentation/kernel/1620907-os_proc_available_memory
 * https://developer.apple.com/documentation/foundation/processinfo/1642454-physicalmemory
 */
class OsProcDeviceMemoryPort: DeviceMemoryPortProtocol {
    private static let LOW_RAM_PHYSICAL_MEMORY_LIMIT_BYTES: UInt64 = 4 * 1024 * 1024 * 1024

    func currentAvailableBytes() -> Int64 {
        return Int64(os_proc_available_memory())
    }

    func currentTotalBytes() -> Int64 {
        return Int64(ProcessInfo.processInfo.physicalMemory)
    }

    func isLowRamDevice() -> Bool {
        return ProcessInfo.processInfo.physicalMemory <= Self.LOW_RAM_PHYSICAL_MEMORY_LIMIT_BYTES
    }
}
