import Foundation

@testable import OnDeviceSpeech

/** Records every event the emitter sends, for the unit tests. */
internal final class RecordingSpeechEventReceiver: SpeechEventReceiver, @unchecked Sendable {
  internal var codes: [SpeechErrorCode] = []
  internal var hypotheses: [String] = []
  internal var messages: [String] = []
  internal var nbEnds = 0
  internal var statements: [SpeechStatement] = []

  internal func onEnd() {
    nbEnds += 1
  }

  internal func onError(code: SpeechErrorCode, message: String) {
    codes.append(code)
    messages.append(message)
  }

  internal func onPartial(text: String) {
    hypotheses.append(text)
  }

  internal func onStatement(statement: SpeechStatement) {
    statements.append(statement)
  }
}
