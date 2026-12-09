import CoreMedia
import Foundation
import Speech
import XCTest

@testable import OnDeviceSpeech

@available(iOS 26, *)
internal final class RecognitionResultReaderTests: XCTestCase {
  internal func testExtractsTheWordTimingsAndConfidences() {
    var text = AttributedString("bonjour monde")
    if let range = text.range(of: "bonjour") {
      text[range].audioTimeRange = CMTimeRange(
        start: CMTime(seconds: 0.1, preferredTimescale: 1000),
        end: CMTime(seconds: 0.6, preferredTimescale: 1000)
      )
      text[range].transcriptionConfidence = 0.9
    }
    if let range = text.range(of: "monde") {
      text[range].audioTimeRange = CMTimeRange(
        start: CMTime(seconds: 0.7, preferredTimescale: 1000),
        end: CMTime(seconds: 1.2, preferredTimescale: 1000)
      )
      text[range].transcriptionConfidence = 0.8
    }

    let words = RecognitionResultReader().getWordsOf(text)

    XCTAssertEqual(words.count, 2)
    XCTAssertEqual(words[0].text, "bonjour")
    XCTAssertEqual(words[0].startMs, 100)
    XCTAssertEqual(words[0].endMs, 600)
    XCTAssertEqual(words[0].confidence, 0.9)
    XCTAssertEqual(words[1].text, "monde")
    XCTAssertEqual(words[1].startMs, 700)
  }

  internal func testReturnsNoWordsWhenTheTextCarriesNoTiming() {
    let text = AttributedString("bonjour monde")

    let words = RecognitionResultReader().getWordsOf(text)

    XCTAssertEqual(words.count, 0)
  }
}
