package expo.modules.ondevicespeech.Platform

import android.os.Handler
import android.os.Looper
import android.speech.SpeechRecognizer
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Runs the recognizer calls that the platform requires on the main thread
 * from the module coroutine, without blocking either thread. */
internal class SpeechMainThread {
  private val handler = Handler(Looper.getMainLooper())

  internal suspend fun <T> await(block: () -> T): T = suspendCancellableCoroutine { continuation ->
    handler.post {
      try {
        continuation.resume(block())
      } catch (error: Throwable) {
        continuation.resumeWithException(error)
      }
    }
  }

  internal fun destroy(recognizer: SpeechRecognizer) {
    handler.post { recognizer.destroy() }
  }

  internal fun post(block: () -> Unit) {
    handler.post { block() }
  }
}
