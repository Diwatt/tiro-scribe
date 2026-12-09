package expo.modules.ondevicespeech

import android.content.Context
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.ondevicespeech.Platform.SpeechAssetInventory
import expo.modules.ondevicespeech.Platform.SpeechTranscriptionEngine
import expo.modules.ondevicespeech.Value.SpeechErrorCode
import expo.modules.ondevicespeech.Value.TranscriptionOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Expo module exposing the Android on-device speech recognizer (docs/LIVE_PIPELINE.md
 * § 5). The module, the session, the event relay, the normalizer and the models are the
 * iOS twins; each platform adds the adapters its API needs (audio pipe, intent).
 */
public class OnDeviceSpeechModule : Module() {
  private var session: OnDeviceSpeechSession? = null

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "OnDeviceSpeech module needs an application context" }

  private val events = SpeechEventPublisher { name, payload -> sendEvent(name, payload) }

  override fun definition() = ModuleDefinition {
    Name("OnDeviceSpeech")
    Events(
      SpeechEventPublisher.PARTIAL_EVENT,
      SpeechEventPublisher.STATEMENT_EVENT,
      SpeechEventPublisher.ERROR_EVENT,
      SpeechEventPublisher.END_EVENT,
    )

    OnDestroy {
      session?.stop()
      session = null
    }

    AsyncFunction("getAvailability").Coroutine { locale: String, _: String ->
      SpeechAssetInventory(context).getAvailabilityOf(locale).toMap()
    }

    AsyncFunction("requestLanguageAssets").Coroutine { locale: String, _: String ->
      SpeechAssetInventory(context).install(locale).value
    }

    AsyncFunction("startTranscription").Coroutine { filePath: String, locale: String, options: Map<String, Any?> ->
      session?.let { running ->
        if (running.isRunning()) {
          throw SpeechException("A transcription session is already running", SpeechErrorCode.SessionBusy)
        }
      }
      val created = OnDeviceSpeechSession(SpeechTranscriptionEngine(context), events)
      session = created
      created.start(filePath, locale, TranscriptionOptions.of(options))
    }

    AsyncFunction("stop") {
      session?.stop()
    }

    AsyncFunction("startStream").Coroutine { locale: String, options: Map<String, Any?> ->
      session?.let { running ->
        if (running.isRunning()) {
          throw SpeechException("A transcription session is already running", SpeechErrorCode.SessionBusy)
        }
      }
      val created = OnDeviceSpeechSession(SpeechTranscriptionEngine(context), events)
      session = created
      created.startStream(locale, TranscriptionOptions.of(options))
    }

    AsyncFunction("pushPcm").Coroutine { data: ByteArray ->
      withContext(Dispatchers.IO) { session?.pushPcm(data) }
    }

    AsyncFunction("finishStream") {
      session?.finishStream()
    }
  }
}
