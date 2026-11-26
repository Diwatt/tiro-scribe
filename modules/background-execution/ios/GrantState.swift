import Foundation

/**
 * GrantState - the one channel between the continued-processing task and the
 * Expo module: ContinuedProcessing reports the grant flips and the module
 * forwards them to JavaScript. The release is emitted at most once per
 * grant, whatever the path (queue empty, expiration, user stop) - one grant,
 * one release. MainActor-isolated: every writer hops to main.
 * ISOMORPHIC: matches Android GrantState and tests.
 */
@MainActor
public final class GrantState {
    public struct Release {
        public let cause: String
        public let reason: String

        public init(cause: String, reason: String) {
            self.cause = cause
            self.reason = reason
        }
    }

    public static let shared = GrantState()

    public private(set) var isGranted = false
    private var listener: Listener?

    public init() {}

    public func bind(_ listener: Listener?) {
        self.listener = listener
    }

    /// Unbinds only its own binding: a JS reload recreates the module and the
    /// predecessor's teardown must not clear the new listener.
    public func unbindIfBound(_ listener: Listener) {
        if listener === self.listener {
            self.listener = nil
        }
    }

    /// Clears everything: no grant in flight, no listener. The unit tests
    /// start from it - the grant state is a process-wide singleton.
    public func reset() {
        listener = nil
        isGranted = false
    }

    public func emitGranted() {
        isGranted = true
        listener?.onGranted()
    }

    public func emitReleased(cause: String, reason: String) {
        guard isGranted else {
            return
        }
        isGranted = false
        listener?.onReleased(Release(cause: cause, reason: reason))
    }

    public protocol Listener: AnyObject {
        func onGranted()

        func onReleased(_ release: Release)
    }
}
