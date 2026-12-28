package expo.modules.securerecorder

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle

/**
 * VoiceLevelEmitter - forwards the microphone level to the module only while
 * the app is in the foreground; backgrounding silences the event without
 * touching the encrypted capture.
 */
internal class VoiceLevelEmitter(
  private val onLevelDbfs: (Double) -> Unit
) {
  private var application: Application? = null
  private var lifecycleCallbacks: Application.ActivityLifecycleCallbacks? = null

  @Volatile
  private var isForeground: Boolean = true

  internal fun startObserving(context: Context?) {
    if (lifecycleCallbacks != null) {
      return
    }
    val targetApplication = context?.applicationContext as? Application ?: return
    val callbacks = object : Application.ActivityLifecycleCallbacks {
      override fun onActivityResumed(activity: Activity) {
        isForeground = true
      }

      override fun onActivityPaused(activity: Activity) {
        isForeground = false
      }

      override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
      override fun onActivityStarted(activity: Activity) {}
      override fun onActivityStopped(activity: Activity) {}
      override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
      override fun onActivityDestroyed(activity: Activity) {}
    }
    targetApplication.registerActivityLifecycleCallbacks(callbacks)
    application = targetApplication
    lifecycleCallbacks = callbacks
  }

  internal fun stopObserving() {
    val callbacks = lifecycleCallbacks ?: return
    application?.unregisterActivityLifecycleCallbacks(callbacks)
    application = null
    lifecycleCallbacks = null
  }

  internal fun emit(levelDbfs: Double) {
    if (!isForeground) {
      return
    }
    onLevelDbfs(levelDbfs)
  }
}
