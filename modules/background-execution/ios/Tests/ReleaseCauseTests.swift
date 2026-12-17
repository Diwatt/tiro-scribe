import XCTest
@testable import BackgroundExecution

/// Unit tests for the release cause and reason wire values: the exact strings
/// JavaScript sees in the released event payload.
/// ISOMORPHIC: exact equivalent of Android ReleaseCauseTest.
final class ReleaseCauseTests: XCTestCase {
    func testCausesCarryTheWireValuesOfTheSharedContract() {
        XCTAssertEqual("released_by_app", ReleaseCause.releasedByApp)
        XCTAssertEqual("released_by_system", ReleaseCause.releasedBySystem)
    }

    func testReasonsCarryTheWireValuesOfTheSharedContract() {
        XCTAssertEqual("queue_empty", ReleaseReason.queueEmpty)
        XCTAssertEqual("expired", ReleaseReason.expired)
    }
}
