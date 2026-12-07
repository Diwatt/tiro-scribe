import Foundation

/** One word with its audio bounds in ms and the engine confidence. */
internal struct SpeechWord: Equatable, Sendable {
  internal let text: String
  internal let startMs: Int
  internal let endMs: Int
  internal let confidence: Double

  internal func with(
    text: String? = nil,
    startMs: Int? = nil,
    endMs: Int? = nil,
    confidence: Double? = nil
  ) -> SpeechWord {
    return SpeechWord(
      text: text ?? self.text,
      startMs: startMs ?? self.startMs,
      endMs: endMs ?? self.endMs,
      confidence: confidence ?? self.confidence
    )
  }

  internal func toMap() -> [String: Any] {
    return ["text": text, "startMs": startMs, "endMs": endMs, "confidence": confidence]
  }
}
