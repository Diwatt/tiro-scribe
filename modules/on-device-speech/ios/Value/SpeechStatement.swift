import Foundation

/** One finalized statement of the OS engine: text, audio bounds and words. */
internal struct SpeechStatement: Equatable, Sendable {
  internal let text: String
  internal let startMs: Int
  internal let endMs: Int
  internal let words: [SpeechWord]

  internal func toMap() -> [String: Any] {
    return [
      "text": text,
      "startMs": startMs,
      "endMs": endMs,
      "words": words.map { word in word.toMap() },
    ]
  }
}
