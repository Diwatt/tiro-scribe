package expo.modules.ondevicespeech.Platform

import android.content.Context
import android.os.Build
import android.speech.ModelDownloadListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.SpeechRecognizer
import expo.modules.ondevicespeech.SpeechException
import expo.modules.ondevicespeech.Value.SpeechAssetStatus
import expo.modules.ondevicespeech.Value.SpeechAvailability
import expo.modules.ondevicespeech.Value.SpeechErrorCode
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Android language-pack adapter: reads and installs the on-device packs
 * through the platform support API; the file injection itself needs API 33,
 * so earlier levels report an unsupported path. */
internal class SpeechAssetInventory(
  private val context: Context,
  private val intents: SpeechRecognitionIntent = SpeechRecognitionIntent(),
  private val mainThread: SpeechMainThread = SpeechMainThread(),
) {
  internal suspend fun getAvailabilityOf(locale: String): SpeechAvailability {
    if (Build.VERSION.SDK_INT < SpeechRecognitionIntent.INJECTION_MIN_API) {
      return getUnsupportedAvailability()
    }
    if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
      return getUnsupportedAvailability()
    }
    val support = getSupportOf(locale) ?: return getUnsupportedAvailability()

    return SpeechAvailability(
      isOnDeviceAvailable = true,
      status = getStatusOf(locale, support),
      installedLanguages = support.installedOnDeviceLanguages,
      pendingLanguages = support.pendingOnDeviceLanguages,
      supportedLanguages = support.supportedOnDeviceLanguages,
    )
  }

  internal suspend fun install(locale: String): SpeechAssetStatus {
    if (Build.VERSION.SDK_INT < SpeechRecognitionIntent.INJECTION_MIN_API) {
      return SpeechAssetStatus.Unsupported
    }

    return downloadPackOf(locale)
  }

  private suspend fun getSupportOf(locale: String): RecognitionSupport? {
    val recognizer = mainThread.await { SpeechRecognizer.createOnDeviceSpeechRecognizer(context) }

    return suspendCancellableCoroutine { continuation ->
      recognizer.checkRecognitionSupport(
        intents.getSupportIntentOf(locale),
        { runnable -> mainThread.post { runnable.run() } },
        object : RecognitionSupportCallback {
          override fun onSupportResult(support: RecognitionSupport) {
            mainThread.destroy(recognizer)
            continuation.resume(support)
          }

          override fun onError(errorCode: Int) {
            mainThread.destroy(recognizer)
            continuation.resume(null)
          }
        },
      )
    }
  }

  private suspend fun downloadPackOf(locale: String): SpeechAssetStatus {
    val recognizer = mainThread.await { SpeechRecognizer.createOnDeviceSpeechRecognizer(context) }

    return suspendCancellableCoroutine { continuation ->
      recognizer.triggerModelDownload(
        intents.getSupportIntentOf(locale),
        { runnable -> mainThread.post { runnable.run() } },
        object : ModelDownloadListener {
          override fun onError(errorCode: Int) {
            mainThread.destroy(recognizer)
            continuation.resumeWithException(
              SpeechException("The language pack download failed ($errorCode)", SpeechErrorCode.AssetNotInstalled),
            )
          }

          override fun onProgress(percent: Int) {
            // progress feeds the availability refresh, not the JS event stream
          }

          override fun onScheduled() {
            // the download was scheduled: onSuccess or onError follows
          }

          override fun onSuccess() {
            mainThread.destroy(recognizer)
            continuation.resume(SpeechAssetStatus.Installed)
          }
        },
      )
    }
  }

  private fun getStatusOf(locale: String, support: RecognitionSupport): SpeechAssetStatus {
    val language = locale.substringBefore('-')
    if (support.installedOnDeviceLanguages.any { installed -> installed.startsWith(language) }) {
      return SpeechAssetStatus.Installed
    }
    if (support.pendingOnDeviceLanguages.any { pending -> pending.startsWith(language) }) {
      return SpeechAssetStatus.Downloading
    }
    if (support.supportedOnDeviceLanguages.any { supported -> supported.startsWith(language) }) {
      return SpeechAssetStatus.Supported
    }

    return SpeechAssetStatus.Unsupported
  }

  private fun getUnsupportedAvailability(): SpeechAvailability =
    SpeechAvailability(false, SpeechAssetStatus.Unsupported, emptyList(), emptyList(), emptyList())
}
