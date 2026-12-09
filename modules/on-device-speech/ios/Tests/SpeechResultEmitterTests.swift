import XCTest

@testable import OnDeviceSpeech

internal final class SpeechResultEmitterTests: XCTestCase {
  private let handler = RecordingSpeechEventReceiver()
  private lazy var emitter = SpeechResultEmitter(eventHandler: handler)

  internal func testDoesNotEmitAnEmptyHypothesis() {
    emitter.emitHypothesis(text: "")

    XCTAssertTrue(handler.hypotheses.isEmpty)
  }

  internal func testEmitsANonEmptyHypothesis() {
    emitter.emitHypothesis(text: "bonjour")

    XCTAssertEqual(handler.hypotheses, ["bonjour"])
  }

  internal func testDoesNotEmitAStatementWithoutTextNorWords() {
    emitter.emitStatement(text: "", words: [], fallbackStartMs: 0, fallbackEndMs: 0)

    XCTAssertTrue(handler.statements.isEmpty)
  }

  internal func testKeepsTheKnownBoundsOfTheWords() {
    emitter.emitStatement(
      text: "bonjour",
      words: [SpeechWord(text: "bonjour", startMs: 100, endMs: 600, confidence: 0.9)],
      fallbackStartMs: 0,
      fallbackEndMs: 1000
    )

    XCTAssertEqual(handler.statements[0].startMs, 100)
    XCTAssertEqual(handler.statements[0].endMs, 600)
  }

  internal func testClosesAnUnknownEndOnTheFallbackEnd() {
    emitter.emitStatement(
      text: "bonjour",
      words: [SpeechWord(text: "bonjour", startMs: 100, endMs: 0, confidence: 0.9)],
      fallbackStartMs: 0,
      fallbackEndMs: 1400
    )

    XCTAssertEqual(handler.statements[0].words[0].endMs, 1400)
    XCTAssertEqual(handler.statements[0].endMs, 1400)
  }

  internal func testFallsBackToTheGivenBoundsWhenTheStatementHasNoWords() {
    emitter.emitStatement(text: "bonjour", words: [], fallbackStartMs: 500, fallbackEndMs: 900)

    XCTAssertEqual(handler.statements[0].startMs, 500)
    XCTAssertEqual(handler.statements[0].endMs, 900)
  }
}
