import XCTest

@testable import OnDeviceSpeech

internal final class SpeechWordNormalizerTests: XCTestCase {
  private let normalizer = SpeechWordNormalizer()

  internal func testTrimsTheTextAndDropsBlankWords() {
    let words = normalizer.normalize(
      [SpeechWord(text: "  bonjour ", startMs: 0, endMs: 400, confidence: 0.9), SpeechWord(text: "   ", startMs: 400, endMs: 500, confidence: 0.9)],
      statementEndMs: 1000
    )

    XCTAssertEqual(words.count, 1)
    XCTAssertEqual(words[0].text, "bonjour")
    XCTAssertEqual(words[0].endMs, 400)
  }

  internal func testKeepsAKnownEndUntouched() {
    let words = normalizer.normalize([SpeechWord(text: "bonjour", startMs: 100, endMs: 600, confidence: 0.9)], statementEndMs: 1000)

    XCTAssertEqual(words[0].endMs, 600)
  }

  internal func testClosesAnUnknownEndOnTheNextWordStart() {
    let words = normalizer.normalize(
      [SpeechWord(text: "bonjour", startMs: 100, endMs: 0, confidence: 0.9), SpeechWord(text: "monde", startMs: 700, endMs: 1200, confidence: 0.8)],
      statementEndMs: 1400
    )

    XCTAssertEqual(words[0].endMs, 700)
    XCTAssertEqual(words[1].endMs, 1200)
  }

  internal func testClosesTheLastUnknownEndOnTheStatementEnd() {
    let words = normalizer.normalize([SpeechWord(text: "bonjour", startMs: 100, endMs: 0, confidence: 0.9)], statementEndMs: 1400)

    XCTAssertEqual(words[0].endMs, 1400)
  }

  internal func testNeverEndsBeforeTheWordStart() {
    let words = normalizer.normalize([SpeechWord(text: "bonjour", startMs: 900, endMs: 0, confidence: 0.9)], statementEndMs: 500)

    XCTAssertEqual(words[0].endMs, 900)
  }
}
