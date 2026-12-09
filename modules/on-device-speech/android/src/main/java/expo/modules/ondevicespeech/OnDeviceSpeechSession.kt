package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Platform.SpeechTranscriptionEngine
import expo.modules.ondevicespeech.Value.TranscriptionOptions

/** One transcription session: the shared lifecycle around the platform engine.
 * It owns the single end of the event stream - stop, natural end and failure
 * all converge to one onEnd - and knows the engine only through its contract. */
internal class OnDeviceSpeechSession(
  private val engine: SpeechTranscriptionEngine,
  private val eventHandler: SpeechEventReceiver,
) {
  private var hasEnded = false

  internal fun isRunning(): Boolean = engine.isRunning() && !hasEnded

  internal suspend fun start(filePath: String, locale: String, options: TranscriptionOptions) {
    hasEnded = false
    engine.start(filePath, locale, options, eventHandler, ::finish)
  }

  internal fun stop() {
    engine.stop()
    finish()
  }

  internal suspend fun startStream(locale: String, options: TranscriptionOptions) {
    hasEnded = false
    engine.startStream(locale, options, eventHandler, ::finish)
  }

  internal fun pushPcm(bytes: ByteArray) {
    engine.pushPcm(bytes)
  }

  internal fun finishStream() {
    engine.finishStream()
  }

  private fun finish() {
    if (hasEnded) {
      return
    }
    hasEnded = true
    eventHandler.onEnd()
  }
}
