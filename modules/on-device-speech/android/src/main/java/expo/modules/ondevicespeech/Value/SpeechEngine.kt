package expo.modules.ondevicespeech.Value

/** The engine the bench asks the platform for: iOS picks between
 * SpeechTranscriber and DictationTranscriber; Android always runs the
 * on-device SpeechRecognizer and only carries the choice for the shared
 * contract. */
internal enum class SpeechEngine(val value: String) {
  DictationTranscriber("dictation-transcriber"),
  SpeechTranscriber("speech-transcriber");

  companion object {
    internal fun of(value: String?): SpeechEngine =
      entries.firstOrNull { engine -> engine.value == value } ?: SpeechTranscriber
  }
}
