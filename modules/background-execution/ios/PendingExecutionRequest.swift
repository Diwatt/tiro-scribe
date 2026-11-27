import Foundation

/**
 * PendingExecutionRequest - the execution request while it has no answer from
 * the system: armed with a deadline at construction, settled exactly once.
 * The system confirming the grant settles it silently (it becomes an
 * ExecutionGrant), the module settling it another way cancels the deadline,
 * and a real expiry fires the rejection once - a settled or replaced request
 * can never reject the next one, because the exact armed fire is the one the
 * scheduler takes back out. The scheduler is injected: the module passes the
 * main task scheduler, the tests pass a manual one.
 * ISOMORPHIC: matches Android PendingExecutionRequest.
 */
@MainActor
public final class PendingExecutionRequest {
    /** Arms a delayed fire and returns its cancellation: the module passes
     * the main task scheduler, the tests a manual one. Main-actor isolated as
     * a whole, the fire and the returned cancellation included (Sendable
     * closures by construction): everything settles on the main actor, from
     * the deadline to the rejection. */
    public typealias Scheduler = @MainActor (_ deadlineMs: UInt64, _ fire: @escaping @MainActor () -> Void) -> @MainActor () -> Void

    /** The main-task scheduler the module uses. */
    public static let mainScheduler: Scheduler = { deadlineMs, fire in
        let task = Task { @MainActor in
            try? await Task.sleep(nanoseconds: deadlineMs * 1_000_000)
            fire()
        }

        return { task.cancel() }
    }

    private var isSettled = false
    private var cancelDeadline: (@MainActor () -> Void)?
    private let onExpired: () -> Void

    public init(scheduler: @escaping Scheduler, deadlineMs: UInt64, onExpired: @escaping () -> Void) {
        self.onExpired = onExpired
        self.cancelDeadline = scheduler(deadlineMs) { [weak self] in
            self?.expire()
        }
    }

    /** The system confirmed the grant: the request becomes an ExecutionGrant,
     * the deadline dies without firing. */
    public func confirmGranted() {
        settle()
    }

    /** The request ends without an agreement (service or submission failure):
     * the deadline dies without firing. */
    public func cancel() {
        settle()
    }

    private func expire() {
        guard !isSettled else {
            return
        }
        isSettled = true
        cancelDeadline = nil
        onExpired()
    }

    private func settle() {
        guard !isSettled else {
            return
        }
        isSettled = true
        cancelDeadline?()
        cancelDeadline = nil
    }
}
