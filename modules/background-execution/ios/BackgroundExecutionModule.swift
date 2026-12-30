import BackgroundTasks
import ExpoModulesCore
import Foundation
import UIKit

/**
 * BackgroundExecutionModule - the Expo module over the grant: the session end
 * requests it (continued-processing task), progress updates ride the task
 * title and progress, and the release reaches JavaScript through GrantState
 * with its cause - exactly once per grant. request resolves when the system
 * confirms the grant, rejects when it refuses or stays silent past the
 * request timeout, and returns the existing grant when one is already active.
 *
 * ISOMORPHIC: matches Android BackgroundExecutionModule method for method
 * (request, updateProgress, release, the same event name and payload shape) -
 * the Android keep-alive and the iOS continued-processing task are the two
 * platform paths of the same BackgroundProcessingFeed contract.
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; every behavior lives in ContinuedProcessing.
 */
struct RequestOptions: Record {
    @Field var title: String = ""
    @Field var totalUnits: Int = 0
}

struct ProgressPayload: Record {
    @Field var title: String = ""
    @Field var completedUnits: Int = 0
    @Field var totalUnits: Int = 0
}

public class BackgroundExecutionModule: Module {
    private static let RELEASED_EVENT = "released"
    private static let CAUSE_KEY = "cause"
    private static let REASON_KEY = "reason"

    /// The system gives a scheduling decision its own pace: past ten seconds,
    /// the request surfaces as timed out instead of hanging forever.
    private static let REQUEST_TIMEOUT_MS: UInt64 = 10_000

    private static let REQUEST_IN_FLIGHT_CODE = "REQUEST_IN_FLIGHT"
    private static let START_FAILED_CODE = "START_FAILED"
    private static let REQUEST_TIMEOUT_CODE = "REQUEST_TIMEOUT"

    /** lazy: the module body is nonisolated, the first access is always
     * main-isolated (OnCreate and the AsyncFunction tasks) - assumeIsolated
     * proves it at runtime instead of trusting a comment. */
    private lazy var continuedProcessing = MainActor.assumeIsolated {
        ContinuedProcessing()
    }
    private var pendingExecutionRequest: PendingExecutionRequest?
    private var pendingRequest: Promise?

    public func definition() -> ModuleDefinition {
        Name("BackgroundExecution")
        Events(Self.RELEASED_EVENT)

        OnCreate {
            // Expo installs the module off the main thread: the grant state
            // and the BGTask registration hop to the main actor.
            Task { @MainActor in
                GrantState.shared.bind(self.grantListener)
                self.continuedProcessing.registerLaunchHandler()
            }
        }

        OnDestroy {
            Task { @MainActor in
                GrantState.shared.unbindIfBound(self.grantListener)
            }
        }

        AsyncFunction("request") { (options: RequestOptions, promise: Promise) in
            Task { @MainActor in
                self.requestGrant(options: options, promise: promise)
            }
        }

        AsyncFunction("updateProgress") { (progress: ProgressPayload) in
            Task { @MainActor in
                self.continuedProcessing.updateProgress(
                    title: progress.title,
                    completedUnits: progress.completedUnits,
                    totalUnits: progress.totalUnits
                )
            }
        }

        AsyncFunction("release") {
            Task { @MainActor in
                self.continuedProcessing.release()
            }
        }

        /// No runtime posting-notification dialog exists on iOS: the port
        /// answers refused without opening anything, matching the Android
        /// method name (the JS contract is shared).
        AsyncFunction("requestNotificationPermission") { (promise: Promise) in
            promise.resolve(["granted": false])
        }
    }

    func emitReleased(cause: String, reason: String) {
        sendEvent(Self.RELEASED_EVENT, [Self.CAUSE_KEY: cause, Self.REASON_KEY: reason])
    }

    @MainActor
    private func requestGrant(options: RequestOptions, promise: Promise) {
        if GrantState.shared.isGranted {
            return promise.resolve(nil)
        }
        if pendingRequest != nil {
            return promise.reject(Self.REQUEST_IN_FLIGHT_CODE, "An execution request is already waiting for the system")
        }
        pendingRequest = promise
        armRequestDeadline()
        continuedProcessing.request(title: options.title, totalUnits: options.totalUnits) { [weak self] error in
            guard let self else {
                return
            }
            if let error {
                self.pendingExecutionRequest?.cancel()
                self.pendingExecutionRequest = nil
                promise.reject(ExecutionRequestException(
                    code: Self.START_FAILED_CODE,
                    message: "The system refused the continued-processing submission: \(error)"
                ))
            }
        }
    }

    /** Arms the request deadline. The system confirms the grant on
     * backgrounding: a deadline firing while the app is still active re-arms
     * instead of rejecting, so the foreground submission survives until the
     * system answers. A silence in the background keeps the timeout. */
    @MainActor
    private func armRequestDeadline() {
        pendingExecutionRequest = PendingExecutionRequest(
            scheduler: PendingExecutionRequest.mainScheduler,
            deadlineMs: BackgroundExecutionModule.REQUEST_TIMEOUT_MS
        ) { [weak self] in
            self?.handleRequestDeadline()
        }
    }

    @MainActor
    private func handleRequestDeadline() {
        if UIApplication.shared.applicationState == .active {
            armRequestDeadline()

            return
        }
        rejectExpiredRequest()
    }

    /** Internal: the GrantListener lives in this file and forwards the
     * system confirmation here. */
    @MainActor
    func resolvePending() {
        pendingExecutionRequest?.confirmGranted()
        pendingExecutionRequest = nil
        let promise = pendingRequest
        pendingRequest = nil
        promise?.resolve(nil)
    }

    @MainActor
    private func rejectExpiredRequest() {
        pendingExecutionRequest = nil
        let promise = pendingRequest
        pendingRequest = nil
        promise?.reject(ExecutionRequestException(
            code: Self.REQUEST_TIMEOUT_CODE,
            message: "The system did not confirm the processing grant within \(Self.REQUEST_TIMEOUT_MS) ms"
        ))
    }

    @MainActor
    private var grantListener: GrantState.Listener {
        GrantListener(module: self)
    }
}

/// The grant listener bridges the ContinuedProcessing flips to the module
/// events; the module reference is weak so GrantState never pins the module
/// lifecycle.
@MainActor
private final class GrantListener: GrantState.Listener {
    private weak var module: BackgroundExecutionModule?

    init(module: BackgroundExecutionModule) {
        self.module = module
    }

    func onGranted() {
        module?.resolvePending()
    }

    func onReleased(_ release: GrantState.Release) {
        module?.emitReleased(cause: release.cause, reason: release.reason)
    }
}
