import CoreMedia
import Foundation
import Speech

/** Extracts the word timings and confidences the engine attached to a result
 * text: every run carrying an audio time range becomes one word on the
 * recording timeline. */
@available(iOS 26, *)
internal struct RecognitionResultReader {
  internal static func getMillisecondsOf(_ time: CMTime) -> Int {
    guard time.isNumeric else {
      return 0
    }

    return Int((time.seconds * 1000).rounded())
  }

  internal func getWordsOf(_ text: AttributedString) -> [SpeechWord] {
    var words: [SpeechWord] = []
    for run in text.runs {
      guard let timeRange = run.audioTimeRange else {
        continue
      }
      words.append(
        SpeechWord(
          text: String(text[run.range].characters),
          startMs: RecognitionResultReader.getMillisecondsOf(timeRange.start),
          endMs: RecognitionResultReader.getMillisecondsOf(timeRange.end),
          confidence: run.transcriptionConfidence ?? 0
        )
      )
    }

    return words
  }
}
