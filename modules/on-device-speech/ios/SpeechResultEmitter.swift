import Foundation

/** Shapes one native result into the domain events the session forwards: the
 * hypothesis text and the finalized statement with its normalized words. The
 * platform keeps only the extraction of the text and the words. */
internal final class SpeechResultEmitter {
  private let eventHandler: SpeechEventReceiver
  private let normalizer: SpeechWordNormalizer

  internal init(
    eventHandler: SpeechEventReceiver,
    normalizer: SpeechWordNormalizer = SpeechWordNormalizer()
  ) {
    self.eventHandler = eventHandler
    self.normalizer = normalizer
  }

  internal func emitHypothesis(text: String) {
    if text.isEmpty {
      return
    }
    eventHandler.onPartial(text: text)
  }

  internal func emitStatement(text: String, words: [SpeechWord], fallbackStartMs: Int, fallbackEndMs: Int) {
    let normalized = normalizer.normalize(words, statementEndMs: fallbackEndMs)
    if text.isEmpty && normalized.isEmpty {
      return
    }
    let startMs = normalized.first?.startMs ?? fallbackStartMs
    let endMs = normalized.last?.endMs ?? max(startMs, fallbackEndMs)

    eventHandler.onStatement(statement: SpeechStatement(text: text, startMs: startMs, endMs: endMs, words: normalized))
  }
}
