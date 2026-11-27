package expo.modules.backgroundexecution

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.interfaces.permissions.Permissions
import expo.modules.backgroundexecution.exception.ExecutionRequestException
import expo.modules.backgroundexecution.keepalive.GrantNotification
import expo.modules.backgroundexecution.keepalive.KeepAlive
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/**
 * BackgroundExecutionModule - the Expo module over the grant: the session end
 * requests it (keep-alive + wake lock), progress updates ride the
 * notification, and the release reaches JavaScript through GrantState with
 * its cause - exactly once per grant. request resolves when the keep-alive
 * confirmed the grant, rejects when the system refuses or stays silent past
 * the request timeout, and returns the existing grant when one is already
 * active.
 *
 * ISOMORPHIC: matches iOS BackgroundExecutionModule method for method (request,
 * updateProgress, release, the same event name and payload shape) - the
 * Android keep-alive and the iOS continued-processing task are the two
 * platform paths of the same BackgroundProcessingFeed contract.
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; every behavior lives in the private methods below it.
 */
class RequestOptions : Record {
    @Field val title: String = ""
    @Field val totalUnits: Int = 0
}

class ProgressOptions : Record {
    @Field val title: String = ""
    @Field val completedUnits: Int = 0
    @Field val totalUnits: Int = 0
}

class BackgroundExecutionModule : Module() {
    private val context: Context
        get() = requireNotNull(appContext.reactContext) { "BackgroundExecution module needs an application context" }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingRequest: Promise? = null
    private var keepAliveTaskId: Int? = null
    private val requestScheduler = object : PendingExecutionRequest.Scheduler {
        override fun post(delayMs: Long, runnable: Runnable) {
            mainHandler.postDelayed(runnable, delayMs)
        }

        override fun cancel(runnable: Runnable) {
            mainHandler.removeCallbacks(runnable)
        }
    }
    private var pendingExecutionRequest: PendingExecutionRequest? = null

    private val grantListener =
        object : GrantState.Listener {
            override fun onGranted() {
                mainHandler.post {
                    startKeepAliveTask()
                    resolvePending()
                }
            }

            override fun onReleased(release: GrantState.Release) {
                mainHandler.post {
                    finishKeepAliveTask()
                    sendEvent(RELEASED_EVENT, mapOf(CAUSE_KEY to release.cause, REASON_KEY to release.reason))
                }
            }

            override fun onStartFailed(message: String) {
                mainHandler.post {
                    rejectWithServiceFailure(message)
                }
            }
        }

    override fun definition() =
        ModuleDefinition {
            Name("BackgroundExecution")
            Events(RELEASED_EVENT)

            OnCreate {
                GrantState.bind(grantListener)
            }

            OnDestroy {
                finishKeepAliveTask()
                GrantState.unbindIfBound(grantListener)
            }

            AsyncFunction("request") { options: RequestOptions, promise: Promise ->
                requestGrant(options, promise)
            }

            AsyncFunction("updateProgress") { progress: ProgressOptions ->
                updateProgress(progress)
            }

            AsyncFunction("release") {
                releaseGrant()
            }

            AsyncFunction("requestNotificationPermission") { promise: Promise ->
                Permissions.askForPermissionsWithPermissionsManager(appContext.permissions, promise, Manifest.permission.POST_NOTIFICATIONS)
            }
        }

    private fun requestGrant(options: RequestOptions, promise: Promise) {
        mainHandler.post {
            if (GrantState.isGranted) {
                promise.resolve(null)

                return@post
            }
            if (pendingRequest != null) {
                promise.reject(REQUEST_IN_FLIGHT_CODE, "An execution request is already waiting for the system", null)

                return@post
            }
            pendingRequest = promise
            pendingExecutionRequest = PendingExecutionRequest(requestScheduler, REQUEST_TIMEOUT_MS) {
                rejectExpiredRequest()
            }
            try {
                context.startForegroundService(KeepAlive.startIntent(context, options.title, options.totalUnits))
            } catch (error: Throwable) {
                pendingExecutionRequest?.cancel()
                pendingExecutionRequest = null
                promise.reject(
                    START_FAILED_CODE,
                    "The system refused the keep-alive start: ${error.message}",
                    ExecutionRequestException("The system refused the keep-alive start", ExecutionRequestException.REFUSED, error),
                )
            }
        }
    }

    private fun updateProgress(progress: ProgressOptions) {
        if (!GrantState.isGranted) {
            return
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(
            GrantNotification.NOTIFICATION_ID,
            GrantNotification.build(context, progress.title, progress.completedUnits, progress.totalUnits),
        )
    }

    private fun releaseGrant() {
        mainHandler.post {
            if (!GrantState.isGranted) {
                return@post
            }
            GrantState.emitReleased(ReleaseCause.RELEASED_BY_APP, ReleaseReason.QUEUE_EMPTY)
            context.stopService(Intent(context, KeepAlive::class.java))
        }
    }

    private fun resolvePending() {
        pendingExecutionRequest?.confirmGranted()
        pendingExecutionRequest = null
        val promise = pendingRequest ?: return
        pendingRequest = null
        promise.resolve(null)
    }

    private fun rejectExpiredRequest() {
        pendingExecutionRequest = null
        val promise = pendingRequest ?: return
        pendingRequest = null
        promise.reject(
            REQUEST_TIMEOUT_CODE,
            "The system did not confirm the processing grant within ${REQUEST_TIMEOUT_MS} ms",
            ExecutionRequestException("The processing grant was not confirmed in time", ExecutionRequestException.TIMEOUT),
        )
    }

    private fun rejectWithServiceFailure(message: String) {
        pendingExecutionRequest?.cancel()
        pendingExecutionRequest = null
        val promise = pendingRequest ?: return
        pendingRequest = null
        promise.reject(
            SERVICE_FAILED_CODE,
            "The keep-alive could not enter the foreground: $message",
            ExecutionRequestException("The keep-alive could not enter the foreground", ExecutionRequestException.SERVICE_FAILED),
        )
    }

    /** The Headless JS task that holds the React timers and event dispatchers
     * awake for the whole grant: without an active task, RN pauses the JS
     * timers and the events once the app is hidden, whatever the foreground
     * service holds. Runs in the app's own React context. */
    private fun startKeepAliveTask() {
        val reactContext = appContext.reactContext as? ReactContext ?: return
        if (keepAliveTaskId != null) {
            return
        }
        keepAliveTaskId = HeadlessJsTaskContext.getInstance(reactContext).startTask(
            HeadlessJsTaskConfig(
                KEEP_ALIVE_TASK_KEY,
                Arguments.createMap(),
                0L, // no timeout: the grant holds the task until its release
                true, // the grant can start while the app is in the foreground
            ),
        )
    }

    private fun finishKeepAliveTask() {
        val reactContext = appContext.reactContext as? ReactContext ?: return
        val taskId = keepAliveTaskId ?: return
        keepAliveTaskId = null
        HeadlessJsTaskContext.getInstance(reactContext).finishTask(taskId)
    }

    companion object {
        const val RELEASED_EVENT = "released"
        const val CAUSE_KEY = "cause"
        const val REASON_KEY = "reason"

        /** The JS-side Headless task key: ProcessingKeepAlive registers the
         * task provider with it, and its promise resolves at the release. */
        const val KEEP_ALIVE_TASK_KEY = "BackgroundExecutionKeepAlive"

        /** The system gives a starting keep-alive a few seconds to call
         * startForeground: past ten seconds, the grant is lost anyway. */
        const val REQUEST_TIMEOUT_MS = 10_000L

        private const val REQUEST_IN_FLIGHT_CODE = "REQUEST_IN_FLIGHT"
        private const val START_FAILED_CODE = "START_FAILED"
        private const val SERVICE_FAILED_CODE = "SERVICE_FAILED"
        private const val REQUEST_TIMEOUT_CODE = "REQUEST_TIMEOUT"
    }
}
