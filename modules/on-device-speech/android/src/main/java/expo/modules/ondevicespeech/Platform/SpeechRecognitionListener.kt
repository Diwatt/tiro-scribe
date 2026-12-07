package expo.modules.ondevicespeech.Platform

import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.util.Log
import expo.modules.ondevicespeech.SpeechEventHandler
import expo.modules.ondevicespeech.SpeechResultEmitter
import expo.modules.ondevicespeech.Value.SpeechErrorCode

/** Receives the recognizer callbacks, extracts the text and the word parts and
 * forwards them to the shared emitter; it asks the engine to finish when the
 * audio is over or the recognizer fails. */
internal class SpeechRecognitionListener(
  private val emitter: SpeechResultEmitter,
  private val eventHandler: SpeechEventHandler,
  private val hasAudioEnded: () -> Boolean,
  private val onFinished: () -> Unit,
  private val parser: RecognitionResultsParser = RecognitionResultsParser(),
) : RecognitionListener {
  override fun onReadyForSpeech(params: Bundle?) {
    Log.d(TAG, "onReadyForSpeech")
  }

  override fun onBeginningOfSpeech() {
    Log.d(TAG, "onBeginningOfSpeech")
  }

  override fun onRmsChanged(rmsdB: Float) {
    // energy of the fed audio, unused by the bench
  }

  override fun onBufferReceived(buffer: ByteArray?) {
    // raw audio callbacks are not requested by this session
  }

  override fun onEndOfSpeech() {
    Log.d(TAG, "onEndOfSpeech")
  }

  override fun onError(error: Int) {
    eventHandler.onError(getCodeOf(error), "The on-device recognizer failed ($error)")
    onFinished()
  }

  override fun onResults(results: Bundle?) {
    if (results != null) {
      emitStatementOf(results)
    }
    if (hasAudioEnded()) {
      onFinished()
    }
  }

  override fun onPartialResults(partialResults: Bundle?) {
    emitter.emitHypothesis(parser.getTextOf(partialResults ?: Bundle()))
  }

  override fun onSegmentResults(segmentResults: Bundle) {
    emitStatementOf(segmentResults)
  }

  override fun onEndOfSegmentedSession() {
    onFinished()
  }

  override fun onEvent(eventType: Int, params: Bundle?) {
    // engine-specific events, unused by the bench
  }

  override fun onLanguageDetection(results: Bundle) {
    // language detection is pinned by EXTRA_LANGUAGE
  }

  private fun emitStatementOf(result: Bundle) {
    Log.d(TAG, "results keys=${parser.getKeyTypesOf(result)}")
    emitter.emitStatement(parser.getTextOf(result), parser.getWordsOf(result), 0, 0)
  }

  private fun getCodeOf(error: Int): SpeechErrorCode = when (error) {
    SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE,
    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED -> SpeechErrorCode.AssetNotInstalled
    else -> SpeechErrorCode.EngineFailed
  }

  companion object {
    private const val TAG = "OnDeviceSpeech"
  }
}
