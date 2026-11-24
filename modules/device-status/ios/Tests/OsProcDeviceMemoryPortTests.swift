#if targetEnvironment(simulator)
import XCTest

@testable import DeviceStatus

/**
 * The simulator build of the memory port falls back to the mach host
 * statistics: os_proc_available_memory is unsupported there and returns 0,
 * which would leave the pipeline budget gated off forever. No Android
 * equivalent: ActivityManager.MemoryInfo never reports a zero available
 * memory, so the fallback branch exists on the iOS simulator only.
 */
class OsProcDeviceMemoryPortTests: XCTestCase {

  func testCurrentAvailableBytesFallsBackToHostStatisticsOnTheSimulator() {
    let port = OsProcDeviceMemoryPort()

    let availableBytes = port.currentAvailableBytes()

    XCTAssertGreaterThan(availableBytes, 0)
  }

  func testCurrentTotalBytesReportsTheHostPhysicalMemory() {
    let port = OsProcDeviceMemoryPort()

    let totalBytes = port.currentTotalBytes()

    XCTAssertGreaterThan(totalBytes, 0)
  }
}
#endif
