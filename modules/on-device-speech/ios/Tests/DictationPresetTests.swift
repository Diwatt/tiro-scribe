import Foundation
import Speech
import XCTest

@testable import OnDeviceSpeech

@available(iOS 26, *)
internal final class DictationPresetTests: XCTestCase {
  internal func testTimeIndexedLongDictationPublishesAudioTimeRanges() {
    let preset = DictationTranscriber.Preset.timeIndexedLongDictation

    print("AUDIT timeIndexedLongDictation transcriptionOptions=\(preset.transcriptionOptions)")
    print("AUDIT timeIndexedLongDictation reportingOptions=\(preset.reportingOptions)")
    print("AUDIT timeIndexedLongDictation attributeOptions=\(preset.attributeOptions)")
    print("AUDIT timeIndexedLongDictation contentHints=\(preset.contentHints)")

    XCTAssertEqual(preset.attributeOptions, [.audioTimeRange])
    XCTAssertTrue(preset.reportingOptions.isEmpty)
  }

  internal func testTimeIndexedTranscriptionWithAlternativesCarriesAudioTimeRanges() {
    let preset = SpeechTranscriber.Preset.timeIndexedTranscriptionWithAlternatives

    print("AUDIT timeIndexedTranscriptionWithAlternatives transcriptionOptions=\(preset.transcriptionOptions)")
    print("AUDIT timeIndexedTranscriptionWithAlternatives reportingOptions=\(preset.reportingOptions)")
    print("AUDIT timeIndexedTranscriptionWithAlternatives attributeOptions=\(preset.attributeOptions)")

    XCTAssertEqual(preset.attributeOptions, [.audioTimeRange])
    XCTAssertEqual(preset.reportingOptions, [.alternativeTranscriptions])
  }
}
