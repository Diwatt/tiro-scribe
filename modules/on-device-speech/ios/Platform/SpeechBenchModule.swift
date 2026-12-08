import Foundation
import Speech

/** The module configuration the bench runs, shared by the availability probe
 * and the engine so the two never diverge: AssetInventory validates the exact
 * configuration the engine uses. The DictationTranscriber preset leaves the
 * reporting options empty and asks for no confidence, which is what the first
 * podcast run measured; the explicit configuration below asks for volatile
 * results, frequent finalization, far-field hints and word confidences.
 * SpeechTranscriber asks for word confidences too: the time-indexed preset only
 * publishes audio time ranges, so the preset alone leaves confidence at zero. */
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
