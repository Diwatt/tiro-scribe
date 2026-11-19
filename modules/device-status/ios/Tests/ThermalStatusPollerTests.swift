import XCTest
@testable import ThermalStatus

/**
 * Unit tests for ThermalStatusPoller (iOS/iPadOS).
 * The change-event semantics live in ThermalLevelChangeTracker (mirrored by
 * Android ThermalLevelChangeTrackerTest); these tests cover the polling loop
 * itself, which is an iOS-only detail of the port (ProcessInfo.thermalState is
 * pull-only, Android gets push notifications from PowerManager).
 */
class ThermalStatusPollerTests: XCTestCase {

  private var port: FakeThermalStatusPort!
  private var timer: FakePollTimer!
  private var receivedRawStatuses: [Int]!
  private var poller: ThermalStatusPoller!

  override func setUp() {
    super.setUp()
    port = FakeThermalStatusPort(rawStatus: 0)
    timer = FakePollTimer()
    receivedRawStatuses = []
    poller = ThermalStatusPoller(port: port, timer: timer) { [weak self] rawStatus in
      self?.receivedRawStatuses.append(rawStatus)
    }
  }

  override func tearDown() {
    poller.stop()
    poller = nil
    receivedRawStatuses = nil
    timer = nil
    port = nil
    super.tearDown()
  }

  func testStartSetsThePollingInterval() {
    poller.start()

    XCTAssertEqual(ThermalStatusPoller.POLL_INTERVAL_MS, timer.setIntervalMs)
  }

  func testEachTickForwardsTheCurrentRawStatus() {
    poller.start()

    port.rawStatus = 1
    timer.fireTick()
    port.rawStatus = 2
    timer.fireTick()

    XCTAssertEqual([1, 2], receivedRawStatuses, "Each tick forwards the raw status as read")
  }

  func testUnchangedRawStatusIsStillForwarded() {
    poller.start()
    timer.fireTick()
    timer.fireTick()

    XCTAssertEqual([0, 0], receivedRawStatuses, "The poller forwards raw readings; change detection happens outside")
  }

  func testStopClearsTheTimer() {
    poller.start()
    poller.stop()

    XCTAssertNil(timer.setIntervalMs)
  }
}
