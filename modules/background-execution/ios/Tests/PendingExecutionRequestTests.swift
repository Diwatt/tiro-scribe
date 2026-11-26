import XCTest

/**
 * Unit tests for PendingExecutionRequest: one request, one ending - the
 * settled gate fires nothing, a replaced request carries no stale deadline
 * from the previous one, and a real expiry fires the rejection exactly once.
 * ISOMORPHIC: exact equivalent of Android PendingExecutionRequestTest.
 */
@MainActor
final class PendingExecutionRequestTests: XCTestCase {
    /** The manual scheduler: the fires are captured, never automatic - the
     * test decides when the deadline expires. */
    private final class ManualScheduler {
        var fires: Array<() -> Void> = []
        var cancellations = 0

        func schedule(_ deadlineMs: UInt64, _ fire: @escaping () -> Void) -> () -> Void {
            fires.append(fire)

            return { [weak self] in
                self?.cancellations += 1
            }
        }

        func fireAll() {
            let captured = fires
            fires = []
            for fire in captured {
                fire()
            }
        }
    }

    /** The reference box the expiration closure counts into: an escaping
     * closure captures a reference, never an inout local. */
    private final class Counter {
        var expirations = 0
    }

    private var scheduler: ManualScheduler!

    override func setUp() {
        super.setUp()
        scheduler = ManualScheduler()
    }

    private func makeRequest(_ counter: Counter) -> PendingExecutionRequest {
        PendingExecutionRequest(scheduler: { [scheduler] deadlineMs, fire in
            scheduler.schedule(deadlineMs, fire)
        }, deadlineMs: 10_000) { [counter] in
            counter.expirations += 1
        }
    }

    func testTheRequestIsArmedAtConstruction() {
        let counter = Counter()

        _ = makeRequest(counter)

        XCTAssertEqual(scheduler.fires.count, 1)
    }

    func testConfirmGrantedSettlesTheRequestAndTheDeadlineNeverFires() {
        let counter = Counter()
        let request = makeRequest(counter)

        request.confirmGranted()
        scheduler.fireAll()

        XCTAssertEqual(scheduler.fires.count, 0)
        XCTAssertEqual(scheduler.cancellations, 1)
        XCTAssertEqual(counter.expirations, 0)
    }

    func testCancelSettlesTheRequestAndTheDeadlineNeverFires() {
        let counter = Counter()
        let request = makeRequest(counter)

        request.cancel()
        scheduler.fireAll()

        XCTAssertEqual(scheduler.fires.count, 0)
        XCTAssertEqual(counter.expirations, 0)
    }

    func testAReplacedRequestCarriesNoStaleDeadlineFromThePreviousOne() {
        let counter = Counter()

        // the first request settles: the system refused it
        let refused = makeRequest(counter)
        refused.cancel()

        // a second request arms a fresh deadline before the old one could have fired
        let second = makeRequest(counter)
        XCTAssertEqual(scheduler.fires.count, 1)
        XCTAssertEqual(scheduler.cancellations, 1)

        // the one deadline in flight is the fresh one: it fires exactly once
        second.confirmGranted()
        scheduler.fireAll()
        XCTAssertEqual(counter.expirations, 0)
    }

    func testARealExpiryFiresTheRejectionExactlyOnce() {
        let counter = Counter()
        let request = makeRequest(counter)

        scheduler.fireAll() // the deadline fires
        request.confirmGranted() // settling after the expiry changes nothing
        scheduler.fireAll() // a late fire settles nothing

        XCTAssertEqual(counter.expirations, 1)
    }
}
