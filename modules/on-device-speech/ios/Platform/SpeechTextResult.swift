import Foundation
import Speech

/** The result text the engine reads: SpeechModuleResult carries the range and
 * the final flag, but the text only exists on the concrete result types. */
@available(iOS 26, *)
internal protocol SpeechTextResult {
  var text: AttributedString { get }
}

@available(iOS 26, *)
extension DictationTranscriber.Result: SpeechTextResult {}

@available(iOS 26, *)
extension SpeechTranscriber.Result: SpeechTextResult {}
