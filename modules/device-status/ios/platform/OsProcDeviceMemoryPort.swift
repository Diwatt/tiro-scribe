import Darwin
import Foundation

/**
 * os_proc_available_memory / ProcessInfo-backed port, the iOS implementation
 * of the isomorphic DeviceMemoryPort surface. IOS SPECIFICITY: the platform
 * exposes no low-RAM flag, so isLowRamDevice is estimated from physical
 * memory against LOW_RAM_PHYSICAL_MEMORY_LIMIT_BYTES - an estimate to be
 * calibrated on device.
 *
 * SIMULATOR SPECIFICITY: os_proc_available_memory is unsupported on the
 * simulator and returns 0 there, so only the simulator build falls back to
 * the mach host statistics. On a device 0 is a legitimate answer (the app is
 * at its limit) and is reported as-is: reading the whole system free memory
 * there would hide the pressure from the budget and invite a jetsam kill.
 *
 * https://developer.apple.com/documentation/kernel/1620907-os_proc_available_memory
 * https://developer.apple.com/documentation/foundation/processinfo/1642454-physicalmemory
 */
class OsProcDeviceMemoryPort: DeviceMemoryPortProtocol {
    private static let LOW_RAM_PHYSICAL_MEMORY_LIMIT_BYTES: UInt64 = 4 * 1024 * 1024 * 1024
    /** The fixed jetsam margin of the pressure gate: the app stops loading
     * models while os_proc_available_memory sits under it. To be calibrated
     * on device. */
    private static let MEMORY_PRESSURE_MARGIN_BYTES: Int64 = 512 * 1024 * 1024

    func currentAvailableBytes() -> Int64 {
        #if targetEnvironment(simulator)
        return Int64(hostAvailableBytes())
        #else
        return Int64(os_proc_available_memory())
        #endif
    }

    func currentTotalBytes() -> Int64 {
        return Int64(ProcessInfo.processInfo.physicalMemory)
    }

    func isLowRamDevice() -> Bool {
        return ProcessInfo.processInfo.physicalMemory <= Self.LOW_RAM_PHYSICAL_MEMORY_LIMIT_BYTES
    }

    func isUnderMemoryPressure() -> Bool {
        // READING: the margin is a fixed jetsam budget (to be calibrated on
        // device): the app stops loading models while os_proc_available_memory
        // sits under it.
        return currentAvailableBytes() <= Self.MEMORY_PRESSURE_MARGIN_BYTES
    }

    #if targetEnvironment(simulator)
    /** Free, inactive and purgeable pages of the Mac host: the memory the
     * simulator process effectively shares with the machine it runs on. */
    private func hostAvailableBytes() -> UInt64 {
        var statistics = vm_statistics64()
        var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.size / MemoryLayout<integer_t>.size)
        let result = withUnsafeMutablePointer(to: &statistics) { pointer in
            pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { integerPointer in
                host_statistics64(mach_host_self(), HOST_VM_INFO64, integerPointer, &count)
            }
        }
        guard result == KERN_SUCCESS else {
            return 0
        }

        return UInt64(statistics.free_count + statistics.inactive_count + statistics.purgeable_count) * UInt64(vm_kernel_page_size)
    }
    #endif
}
