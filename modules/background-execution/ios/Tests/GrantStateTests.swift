import XCTest
@testable import BackgroundExecution

/// Unit tests for GrantState: one grant, one release - the release flip is
/// emitted exactly once per grant, whatever the paths that trigger it.
/// ISOMORPHIC: exact equivalent of Android GrantStateTest.
@MainActor
final class GrantStateTests: XCTestCase {
    private final class RecordingListener: GrantState.Listener {
        private(set) var grants = 0
        private(set) var releases: [GrantState.Release] = []

        func onGranted() {
            grants += 1
        }

        func onReleased(_ release: GrantState.Release) {
            releases.append(release)
        }
    }

    override func setUp() {
        super.setUp()
        GrantState.shared.reset()
    }

    func testGrantedFlipsTheStateAndReachesTheListener() {
        let listener = RecordingListener()
        GrantState.shared.bind(listener)

        GrantState.shared.emitGranted()

        XCTAssertTrue(GrantState.shared.isGranted)
        XCTAssertEqual(listener.grants, 1)
    }

    func testReleasedWithoutAGrantEmitsNothing() {
        let listener = RecordingListener()
        GrantState.shared.bind(listener)

        GrantState.shared.emitReleased(
            cause: ReleaseCause.releasedByApp,
            reason: ReleaseReason.queueEmpty
        )

        XCTAssertFalse(GrantState.shared.isGranted)
        XCTAssertEqual(listener.releases.count, 0)
    }

    func testTheFirstReleaseWinsAndEveryLaterOneIsDropped() {
        let listener = RecordingListener()
        GrantState.shared.bind(listener)
        GrantState.shared.emitGranted()

        GrantState.shared.emitReleased(
            cause: ReleaseCause.releasedBySystem,
            reason: ReleaseReason.expired
        )
        GrantState.shared.emitReleased(
            cause: ReleaseCause.releasedByApp,
            reason: ReleaseReason.queueEmpty
        )

        XCTAssertFalse(GrantState.shared.isGranted)
        XCTAssertEqual(listener.releases.count, 1)
        XCTAssertEqual(listener.releases[0].cause, ReleaseCause.releasedBySystem)
        XCTAssertEqual(listener.releases[0].reason, ReleaseReason.expired)
    }

    func testASecondGrantAfterAReleasedOneIsGrantedAgain() {
        let listener = RecordingListener()
        GrantState.shared.bind(listener)
        GrantState.shared.emitGranted()
        GrantState.shared.emitReleased(
            cause: ReleaseCause.releasedByApp,
            reason: ReleaseReason.queueEmpty
        )

        GrantState.shared.emitGranted()

        XCTAssertTrue(GrantState.shared.isGranted)
        XCTAssertEqual(listener.grants, 2)
    }

    func testUnbindIfBoundClearsItsOwnBinding() {
        let listener = RecordingListener()
        GrantState.shared.bind(listener)

        GrantState.shared.unbindIfBound(listener)

        GrantState.shared.emitGranted()
        XCTAssertEqual(listener.grants, 0)
    }

    func testUnbindIfBoundKeepsTheBindingOfAnotherListener() {
        let boundListener = RecordingListener()
        let tornDownListener = RecordingListener()
        GrantState.shared.bind(boundListener)

        GrantState.shared.unbindIfBound(tornDownListener)

        GrantState.shared.emitGranted()
        XCTAssertEqual(boundListener.grants, 1)
    }
}
