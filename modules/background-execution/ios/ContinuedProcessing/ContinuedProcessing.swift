import BackgroundTasks
import Foundation
import UIKit

/**
 * ContinuedProcessing - the iOS side of the grant: the session end submits a
 * BGContinuedProcessingTaskRequest, the grant confirms through the launch
 * handler, progress rides the task title and progress (the system reclaims
 * first the tasks that barely progress), and the expiration handler is the
 * one system release - iOS does not distinguish the deadline from a user
 * stop, both surface as expired. The launch handler registration happens
 * once per process: a JS reload recreates the module and a second
 * registration would throw. MainActor-isolated: BGTaskScheduler calls and
 * the GrantState flips live on the main thread.
 * ISOMORPHIC: matches Android KeepAlive method for method (request,
 * updateProgress, release, the grant flips through GrantState).
 */
@MainActor
public final class ContinuedProcessing {
    public static let TASK_IDENTIFIER = "app.tiroscribe.background.processing"
    // BGTaskScheduler accepts one registration per process: a JS reload recreates
    // the module and a second register would throw.
    private static var hasRegisteredLaunchHandler = false

    private let grantState: GrantState
    private var continuedTask: BGContinuedProcessingTask?
    private var pendingTotalUnits = 0

    public init(grantState: GrantState = .shared) {
        self.grantState = grantState
    }

    /// Registers the BGTask launch handler: must run before the app finishes
    /// launching, or a system relaunch mid-task gets killed.
    public func registerLaunchHandler() {
        guard !ContinuedProcessing.hasRegisteredLaunchHandler else {
            return
        }
        ContinuedProcessing.hasRegisteredLaunchHandler = true
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.TASK_IDENTIFIER, using: nil) { [weak self] task in
            guard let continued = task as? BGContinuedProcessingTask else {
                task.setTaskCompleted(success: false)

                return
            }
            Task { @MainActor in
                self?.takeContinuedTask(continued)
            }
        }
    }

    /// The session ended: submits the continued-processing request. The
    /// strategy is .fail - the submission either lands now or reports a
    /// refusal, never a silent queuing past the request deadline. The
    /// completion carries the submission refusal; the grant confirmation
    /// itself arrives through GrantState, whatever the delay the system takes.
    public func request(title: String, totalUnits: Int, completion: @escaping (Error?) -> Void) {
        if grantState.isGranted {
            return completion(nil)
        }
        pendingTotalUnits = max(totalUnits, 0)
        let request = BGContinuedProcessingTaskRequest(
            identifier: Self.TASK_IDENTIFIER,
            title: title,
            subtitle: Self.appDisplayName
        )
        request.strategy = .fail
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            return completion(error)
        }
        completion(nil)
    }

    /// Progress: the task title and its progress bar - updating regularly
    /// matters, the system reclaims first the tasks that barely progress.
    public func updateProgress(title: String, completedUnits: Int, totalUnits: Int) {
        guard let task = continuedTask else {
            return
        }
        task.updateTitle(title, subtitle: Self.appDisplayName)
        task.progress.totalUnitCount = Int64(max(totalUnits, 0))
        task.progress.completedUnitCount = Int64(max(completedUnits, 0))
    }

    /// The app hands the grant back: completes the task - the expiration
    /// handler does not fire after setTaskCompleted.
    public func release() {
        guard grantState.isGranted else {
            return
        }
        grantState.emitReleased(
            cause: ReleaseCause.releasedByApp,
            reason: ReleaseReason.queueEmpty
        )
        finishContinuedTask()
    }

    private func takeContinuedTask(_ task: BGContinuedProcessingTask) {
        continuedTask = task
        // the bar is fixed at the take, from the total the request carried:
        // the system reclaims first the tasks that barely progress
        task.progress.totalUnitCount = Int64(pendingTotalUnits)
        task.expirationHandler = { [weak self] in
            Task { @MainActor in
                guard let self else {
                    return
                }
                self.grantState.emitReleased(
                    cause: ReleaseCause.releasedBySystem,
                    reason: ReleaseReason.expired
                )
                self.finishContinuedTask()
            }
        }
        grantState.emitGranted()
    }

    private func finishContinuedTask() {
        guard let task = continuedTask else {
            return
        }
        task.setTaskCompleted(success: true)
        continuedTask = nil
    }

    private static var appDisplayName: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String
            ?? Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String
            ?? ""
    }
}
