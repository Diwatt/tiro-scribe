package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechWord

/** Keeps a word list well-formed: blank parts dropped, text trimmed, and an
 * end the platform left unknown (zero or before the start) closed on the next
 * word's start or on the statement end. */
internal class SpeechWordNormalizer {
  internal fun normalize(words: List<SpeechWord>, statementEndMs: Long): List<SpeechWord> {
    val kept = words
      .map { word -> word.copy(text = word.text.trim()) }
      .filter { word -> word.text.isNotEmpty() }

    return kept.mapIndexed { index, word ->
      if (word.endMs > word.startMs) {
        return@mapIndexed word
      }
      val nextStart = kept.getOrNull(index + 1)?.startMs ?: statementEndMs
      word.copy(endMs = maxOf(word.startMs, nextStart))
    }
  }
}
