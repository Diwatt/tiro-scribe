import Foundation
import Speech

/** The module configuration the engine and the availability probe share, so the
 * two never diverge: word confidences come from the explicit attribute options,
 * the presets alone leaving them at zero. */
@available(iOS 26, *)
internal extension DictationTranscriber {
  convenience init(benchLocale locale: Locale) {
    self.init(
      locale: locale,
      contentHints: [.farField],
      transcriptionOptions: [.punctuation],
      reportingOptions: [.volatileResults, .frequentFinalization],
      attributeOptions: [.audioTimeRange, .transcriptionConfidence]
    )
  }
}

@available(iOS 26, *)
internal extension SpeechEngine {
  func moduleOf(locale: Locale) -> any SpeechModule {
    switch self {
    case .dictationTranscriber:
      return DictationTranscriber(benchLocale: locale)
    case .speechTranscriber:
      return SpeechTranscriber(benchLocale: locale)
    }
  }
}

@available(iOS 26, *)
internal extension SpeechTranscriber {
  convenience init(benchLocale locale: Locale) {
    self.init(
      locale: locale,
      transcriptionOptions: [],
      reportingOptions: [.alternativeTranscriptions],
      attributeOptions: [.audioTimeRange, .transcriptionConfidence]
    )
  }
}
