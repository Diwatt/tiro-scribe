import XCTest
@testable import ThermalStatus

/**
 * Unit tests for ThermalLevelChangeTracker (iOS/iPadOS).
 * Tests match Android ThermalLevelChangeTrackerTest structure, case names and
 * expectations one to one.
 */
class ThermalLevelChangeTrackerTests: XCTestCase {

  func testFirstReadPrimesTheBaselineWithoutBeingNew() {
    let tracker = ThermalLevelChangeTracker()

    XCTAssertFalse(tracker.isNewLevel(0), "The first reading primes the baseline, not a change")
  }

  func testSameLevelAgainIsNotNew() {
    let tracker = ThermalLevelChangeTracker()

    tracker.isNewLevel(1)

    XCTAssertFalse(tracker.isNewLevel(1), "No change means not new")
  }

  func testADifferentLevelIsNew() {
    let tracker = ThermalLevelChangeTracker()

    tracker.isNewLevel(1)

    XCTAssertTrue(tracker.isNewLevel(2))
  }

  func testGoingBackToAnEarlierLevelIsNew() {
    let tracker = ThermalLevelChangeTracker()

    tracker.isNewLevel(2)

    XCTAssertTrue(tracker.isNewLevel(1))
  }
}
