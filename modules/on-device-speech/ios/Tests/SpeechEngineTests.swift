import XCTest

@testable import OnDeviceSpeech

internal final class SpeechEngineTests: XCTestCase {
  internal func testMapsAKnownValue() {
    XCTAssertEqual(SpeechEngine.of(value: "dictation-transcriber"), .dictationTranscriber)
    XCTAssertEqual(SpeechEngine.of(value: "speech-transcriber"), .speechTranscriber)
  }

  internal func testFallsBackToTheTranscriberOnAnUnknownOrMissingValue() {
    XCTAssertEqual(SpeechEngine.of(value: "unknown"), .speechTranscriber)
    XCTAssertEqual(SpeechEngine.of(value: nil), .speechTranscriber)
  }
}
