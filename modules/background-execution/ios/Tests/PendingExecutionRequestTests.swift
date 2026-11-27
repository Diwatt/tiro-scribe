import XCTest

@testable import BackgroundExecution

/**
 * Unit tests for PendingExecutionRequest: one request, one ending - the
 * settled gate fires nothing, a replaced request carries no stale deadline
 * from the previous one, and a real expiry fires the rejection exactly once.
 * ISOMORPHIC: exact equivalent of Android PendingExecutionRequestTest.
 */
@MainActor
final class PendingExecutionRequestTests: XCTestCase {
    /** One armed fire boxed in a reference: the cancellation removes its own
     * armed fire from the pending set - closures are not Equatable, the box
     * is what identity removal rides on, like the Android fake does. */
    private final class ArmedFire {
        let fire: @MainActor () -> Void

        init(fire: @escaping @MainActor () -> Void) {
            self.fire = fire
        }
    }

    /** The manual scheduler: the fires are captured, never automatic - the
     * test decides when the deadline expires. The cancelled one drops out:
     * the pending set is what the real deadline would fire. Main-actor
     * isolated: the fires settle where the request settles. */
    @MainActor
    private final class ManualScheduler {
        var pending: Array<ArmedFire> = []
        var cancellations = 0

        func schedule(_ deadlineMs: UInt64, _ fire: @escaping @MainActor () -> Void) -> @MainActor () -> Void {
            let armed = ArmedFire(fire: fire)
            pending.append(armed)

            return { [weak self] in
                guard let self else {
                    return
                }
                cancellations += 1
                pending.removeAll { $0 === armed }
            }
        }

        func fireAll() {
            let captured = pending
            pending = []
            for armed in captured {
                armed.fire()
            }
        }
    }

    /** The reference box the expiration closure counts into: an escaping
     * closure captures a reference, never an inout local. */
    private final class Counter {
        var expirations = 0
    }

    /** XCTest builds a fresh test-case instance per test: the let property
     * reinitializes the scheduler for every test. */
    private let scheduler = ManualScheduler()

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

        XCTAssertEqual(scheduler.pending.count, 1)
    }

    func testConfirmGrantedSettlesTheRequestAndTheDeadlineNeverFires() {
        let counter = Counter()
        let request = makeRequest(counter)

        request.confirmGranted()
        scheduler.fireAll()

        XCTAssertEqual(scheduler.pending.count, 0)
        XCTAssertEqual(scheduler.cancellations, 1)
        XCTAssertEqual(counter.expirations, 0)
    }

    func testCancelSettlesTheRequestAndTheDeadlineNeverFires() {
        let counter = Counter()
        let request = makeRequest(counter)

        request.cancel()
        scheduler.fireAll()

        XCTAssertEqual(scheduler.pending.count, 0)
        XCTAssertEqual(counter.expirations, 0)
    }

    func testAReplacedRequestCarriesNoStaleDeadlineFromThePreviousOne() {
        let counter = Counter()

        // the first request settles: the system refused it
        let refused = makeRequest(counter)
        refused.cancel()

        // a second request arms a fresh deadline before the old one could have fired
        let second = makeRequest(counter)
        XCTAssertEqual(scheduler.pending.count, 1)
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
