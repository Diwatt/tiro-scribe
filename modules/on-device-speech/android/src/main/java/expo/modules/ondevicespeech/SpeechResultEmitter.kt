package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechStatement
import expo.modules.ondevicespeech.Value.SpeechWord

/** Shapes one native result into the domain events the session forwards: the
 * hypothesis text and the finalized statement with its normalized words. The
 * platform keeps only the extraction of the text and the words. */
internal class SpeechResultEmitter(
  private val eventHandler: SpeechEventReceiver,
  private val normalizer: SpeechWordNormalizer = SpeechWordNormalizer(),
) {
  internal fun emitHypothesis(text: String) {
    if (text.isEmpty()) {
      return
    }
    eventHandler.onPartial(text)
  }

  internal fun emitStatement(text: String, words: List<SpeechWord>, fallbackStartMs: Long, fallbackEndMs: Long) {
    val normalized = normalizer.normalize(words, fallbackEndMs)
    if (text.isEmpty() && normalized.isEmpty()) {
      return
    }
    val startMs = normalized.firstOrNull()?.startMs ?: fallbackStartMs
    val endMs = normalized.lastOrNull()?.endMs ?: maxOf(startMs, fallbackEndMs)
    eventHandler.onStatement(SpeechStatement(text, startMs, endMs, normalized))
  }
}
