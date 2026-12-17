import XCTest
@testable import BackgroundExecution

/// Unit tests for ContinuedProcessing: an already-granted request completes
/// immediately, releasing hands the grant back exactly once, and progress
/// without a task is a no-op. The submission and expiration paths need a
/// live BGTaskScheduler, so they are covered on device.
/// ISOMORPHIC: matches Android KeepAlive method for method (request,
/// updateProgress, release, the grant flips through GrantState).
@MainActor
final class ContinuedProcessingTests: XCTestCase {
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

    private var listener: RecordingListener!
    private var processing: ContinuedProcessing!

    override func setUp() {
        super.setUp()
        GrantState.shared.reset()
        listener = RecordingListener()
        GrantState.shared.bind(listener)
        processing = ContinuedProcessing()
    }

    override func tearDown() {
        GrantState.shared.reset()
        listener = nil
        processing = nil
        super.tearDown()
    }

    func testRequestWhileGrantedCompletesImmediately() {
        GrantState.shared.emitGranted()
        var completionError: Error?
        var completed = false

        processing.request(title: "Working", totalUnits: 3) { error in
            completed = true
            completionError = error
        }

        XCTAssertTrue(completed)
        XCTAssertNil(completionError)
        XCTAssertTrue(GrantState.shared.isGranted)
        XCTAssertEqual(listener.grants, 1)
    }

    func testReleaseEmitsTheAppCauseExactlyOnce() {
        GrantState.shared.emitGranted()

        processing.release()
        processing.release()

        XCTAssertFalse(GrantState.shared.isGranted)
        XCTAssertEqual(listener.releases.count, 1)
        XCTAssertEqual(listener.releases.first?.cause, ReleaseCause.releasedByApp)
        XCTAssertEqual(listener.releases.first?.reason, ReleaseReason.queueEmpty)
    }

    func testReleaseWithoutAGrantIsANoOp() {
        processing.release()

        XCTAssertFalse(GrantState.shared.isGranted)
        XCTAssertEqual(listener.releases.count, 0)
    }

    func testUpdateProgressWithoutATaskIsANoOp() {
        processing.updateProgress(title: "Working", completedUnits: 1, totalUnits: 3)

        XCTAssertFalse(GrantState.shared.isGranted)
        XCTAssertEqual(listener.releases.count, 0)
    }
}
