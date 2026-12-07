import Foundation

/** Keeps a word list well-formed: blank parts dropped, text trimmed, and an
 * end the platform left unknown (zero or before the start) closed on the next
 * word's start or on the statement end. */
internal struct SpeechWordNormalizer {
  internal func normalize(_ words: [SpeechWord], statementEndMs: Int) -> [SpeechWord] {
    let kept = words
      .map { word in word.with(text: word.text.trimmingCharacters(in: .whitespacesAndNewlines)) }
      .filter { word in !word.text.isEmpty }

    return kept.enumerated().map { index, word in
      if word.endMs > word.startMs {
        return word
      }
      let nextStart = index + 1 < kept.count ? kept[index + 1].startMs : statementEndMs

      return word.with(endMs: max(word.startMs, nextStart))
    }
  }
}
