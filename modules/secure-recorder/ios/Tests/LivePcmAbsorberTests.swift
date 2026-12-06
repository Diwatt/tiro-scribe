import XCTest
import Foundation
@testable import SecureRecorder

/**
 * Unit tests for LivePcmAbsorber (iOS/iPadOS).
 * Isomorphic with Android LivePcmAbsorberTest: each conditional branch has at
 * at least one test - inactive absorber drops, full queue gap marker, gap
 * coalescing, ended pull-through, fresh-capture reset.
 */
final class LivePcmAbsorberTests: XCTestCase {

  // MARK: - Branch: inactive absorber counts without queueing

  func testInactiveAbsorberCountsConsumedSamplesWithoutQueueing() {
    let absorber = LivePcmAbsorber()

    absorber.absorb(bytes: Data(repeating: 0, count: 64))

    XCTAssertEqual(32, absorber.getConsumedSamples())
    XCTAssertNil(absorber.take())
  }

  // MARK: - Branch: active absorber queues in order with absolute start samples

  func testActiveAbsorberQueuesEveryLotInOrderWithItsAbsoluteStartSample() {
    let absorber = LivePcmAbsorber()
    absorber.activate()

    absorber.absorb(bytes: Data(repeating: 0, count: 20))
    absorber.absorb(bytes: Data(repeating: 0, count: 30))

    let first = absorber.take()
    let second = absorber.take()
    XCTAssertNotNil(first)
    XCTAssertNotNil(second)
    XCTAssertEqual(0, first?.startSample)
    XCTAssertEqual(10, first?.nbSamples)
    XCTAssertEqual(10, second?.startSample)
    XCTAssertEqual(15, second?.nbSamples)
    XCTAssertNil(absorber.take())
  }

  // MARK: - Branch: full queue turns the arriving lot into a gap marker

  func testFullQueueTurnsTheArrivingLotIntoAGapMarker() {
    let absorber = LivePcmAbsorber(maxPendingBytes: 16)
    absorber.activate()

    absorber.absorb(bytes: Data(repeating: 0, count: 16))
    absorber.absorb(bytes: Data(repeating: 0, count: 20))

    let samples = absorber.take()
    let gap = absorber.take()
    XCTAssertNotNil(samples)
    XCTAssertEqual(false, samples?.isGap)
    XCTAssertNotNil(gap)
    XCTAssertEqual(true, gap?.isGap)
    XCTAssertEqual(8, gap?.startSample)
    XCTAssertEqual(10, gap?.nbSamples)
    XCTAssertNil(absorber.take())
  }

  // MARK: - Branch: consecutive saturated lots coalesce into one gap marker

  func testConsecutiveSaturatedLotsCoalesceIntoOneGapMarker() {
    let absorber = LivePcmAbsorber(maxPendingBytes: 16)
    absorber.activate()

    absorber.absorb(bytes: Data(repeating: 0, count: 16))
    absorber.absorb(bytes: Data(repeating: 0, count: 20))
    absorber.absorb(bytes: Data(repeating: 0, count: 24))

    let samples = absorber.take()
    let gap = absorber.take()
    XCTAssertNotNil(samples)
    XCTAssertNotNil(gap)
    XCTAssertEqual(8, gap?.startSample)
    XCTAssertEqual(22, gap?.nbSamples)
    XCTAssertNil(absorber.take())
  }

  // MARK: - Branch: gap markers count as consumed samples

  func testGapMarkersCountAsConsumedSamplesInTheCounter() {
    let absorber = LivePcmAbsorber(maxPendingBytes: 16)
    absorber.activate()

    absorber.absorb(bytes: Data(repeating: 0, count: 16))
    absorber.absorb(bytes: Data(repeating: 0, count: 20))

    XCTAssertEqual(18, absorber.getConsumedSamples())
  }

  // MARK: - Branch: ended absorber pulls through then reports ended

  func testEndedAbsorberPullsItsPendingLotsThroughThenReportsEnded() {
    let absorber = LivePcmAbsorber()
    absorber.activate()
    absorber.absorb(bytes: Data(repeating: 0, count: 10))
    absorber.markEnded()

    absorber.absorb(bytes: Data(repeating: 0, count: 10))

    XCTAssertNotNil(absorber.take())
    XCTAssertNil(absorber.take())
    XCTAssertTrue(absorber.isEnded())
  }

  // MARK: - Branch: deactivate drops pending lots

  func testDeactivateDropsThePendingLots() {
    let absorber = LivePcmAbsorber()
    absorber.activate()
    absorber.absorb(bytes: Data(repeating: 0, count: 10))
    absorber.deactivate()

    XCTAssertNil(absorber.take())
    XCTAssertFalse(absorber.isEnded())
  }

  // MARK: - Branch: reset clears counter and ended flag

  func testResetClearsTheCounterAndTheEndedFlagForAFreshCapture() {
    let absorber = LivePcmAbsorber()
    absorber.activate()
    absorber.absorb(bytes: Data(repeating: 0, count: 16))
    absorber.markEnded()
    absorber.reset()

    XCTAssertEqual(0, absorber.getConsumedSamples())
    XCTAssertFalse(absorber.isEnded())
    // The module re-activates the absorber after the fresh session start:
    // reset does not activate on its own.
    absorber.activate()
    absorber.absorb(bytes: Data(repeating: 0, count: 8))

    XCTAssertEqual(0, absorber.take()?.startSample)
    XCTAssertEqual(4, absorber.getConsumedSamples())
  }
}
