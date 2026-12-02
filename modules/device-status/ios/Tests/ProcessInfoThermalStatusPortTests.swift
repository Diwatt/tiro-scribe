import XCTest
@testable import DeviceStatus

/**
 * Unit tests for ProcessInfoThermalStatusPort (iOS/iPadOS): the emulation of
 * the isomorphic push surface. Android needs no counterpart: PowerManager
 * pushes natively (the Android port is a plain system wrap, no logic to test).
 */
class ProcessInfoThermalStatusPortTests: XCTestCase {

  private var timer: FakePollTimer!
  private var port: ProcessInfoThermalStatusPort!

  override func setUp() {
    super.setUp()
    timer = FakePollTimer()
    port = ProcessInfoThermalStatusPort(timer: timer)
  }

  override func tearDown() {
    port = nil
    timer = nil
    super.tearDown()
  }

  func testCurrentRawStatusReadsProcessInfo() {
    XCTAssertEqual(ProcessInfo.processInfo.thermalState.rawValue, port.currentRawStatus())
  }

  func testCurrentRawHeadroomIsUnknown() {
    XCTAssertTrue(port.currentRawHeadroom().isNaN, "iOS has no headroom API: NaN means unknown")
  }

  func testRegisteredListenersReceiveTheRawStatusOnEachTick() {
    var received: [Int] = []
    port.addRawStatusListener { rawStatus in received.append(rawStatus) }

    timer.fireTick()
    timer.fireTick()

    XCTAssertEqual(
      [ProcessInfo.processInfo.thermalState.rawValue, ProcessInfo.processInfo.thermalState.rawValue],
      received
    )
  }

  func testAllRegisteredListenersReceiveTheRawStatus() {
    var first: [Int] = []
    var second: [Int] = []
    port.addRawStatusListener { rawStatus in first.append(rawStatus) }
    port.addRawStatusListener { rawStatus in second.append(rawStatus) }

    timer.fireTick()

    XCTAssertEqual(1, first.count)
    XCTAssertEqual(1, second.count)
  }

  func testRemoveRawStatusListenersDetachesEveryListenerAndStopsThePoller() {
    var received: [Int] = []
    port.addRawStatusListener { rawStatus in received.append(rawStatus) }

    port.removeRawStatusListeners()

    XCTAssertNil(timer.setIntervalMs, "the poller stops with the listeners: no tick survives the teardown")
    timer.fireTick()
    XCTAssertTrue(received.isEmpty)
  }

  func testStartSetsTheIsomorphicPollInterval() {
    XCTAssertEqual(ThermalStatusPoller.POLL_INTERVAL_MS, timer.setIntervalMs)
  }
}
