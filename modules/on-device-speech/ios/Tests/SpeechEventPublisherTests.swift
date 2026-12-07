import XCTest

@testable import OnDeviceSpeech

internal final class SpeechEventPublisherTests: XCTestCase {
  private var names: [String] = []
  private var payloads: [[String: Any]] = []
  private lazy var publisher = SpeechEventPublisher { name, payload in
    self.names.append(name)
    self.payloads.append(payload)
  }

  internal func testPublishesTheEndEvent() {
    publisher.onEnd()

    XCTAssertEqual(names, [SpeechEventPublisher.END_EVENT])
    XCTAssertTrue(payloads[0].isEmpty)
  }

  internal func testPublishesTheErrorCodeAndMessage() {
    publisher.onError(code: .assetNotInstalled, message: "boom")

    XCTAssertEqual(names, [SpeechEventPublisher.ERROR_EVENT])
    XCTAssertEqual(payloads[0]["code"] as? String, "ASSET_NOT_INSTALLED")
    XCTAssertEqual(payloads[0]["message"] as? String, "boom")
  }

  internal func testPublishesTheHypothesisText() {
    publisher.onPartial(text: "bonjour")

    XCTAssertEqual(names, [SpeechEventPublisher.PARTIAL_EVENT])
    XCTAssertEqual(payloads[0]["text"] as? String, "bonjour")
  }

  internal func testPublishesTheStatementMap() {
    let statement = SpeechStatement(
      text: "bonjour",
      startMs: 0,
      endMs: 500,
      words: [SpeechWord(text: "bonjour", startMs: 0, endMs: 500, confidence: 0.9)]
    )

    publisher.onStatement(statement: statement)

    XCTAssertEqual(names, [SpeechEventPublisher.STATEMENT_EVENT])
    XCTAssertEqual(payloads[0]["text"] as? String, "bonjour")
    XCTAssertEqual((payloads[0]["words"] as? [[String: Any]])?.count, 1)
  }
}
