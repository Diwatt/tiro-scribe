import Foundation

/** The engine the bench asks the platform for: iOS picks between
 * SpeechTranscriber and DictationTranscriber; Android always runs the
 * on-device SpeechRecognizer and only carries the choice for the shared
 * contract. */
internal enum SpeechEngine: String {
  case dictationTranscriber = "dictation-transcriber"
  case speechTranscriber = "speech-transcriber"

  internal static func of(value: String?) -> SpeechEngine {
    return value.flatMap { SpeechEngine(rawValue: $0) } ?? .speechTranscriber
  }
}
