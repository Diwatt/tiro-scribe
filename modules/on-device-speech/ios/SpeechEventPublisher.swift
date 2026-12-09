import Foundation

/** Publishes the session callbacks on the Expo event stream: the module hands
 * over its emitter, the session only sees the handler contract. */
internal final class SpeechEventPublisher: SpeechEventReceiver, @unchecked Sendable {
  internal static let END_EVENT = "onEnd"
  internal static let ERROR_EVENT = "onError"
  internal static let PARTIAL_EVENT = "onPartial"
  internal static let STATEMENT_EVENT = "onStatement"

  private let emit: @Sendable (String, [String: Any]) -> Void

  internal init(emit: @escaping @Sendable (String, [String: Any]) -> Void) {
    self.emit = emit
  }

  internal func onEnd() {
    emit(Self.END_EVENT, [:])
  }

  internal func onError(code: SpeechErrorCode, message: String) {
    emit(Self.ERROR_EVENT, ["code": code.rawValue, "message": message])
  }

  internal func onPartial(text: String) {
    emit(Self.PARTIAL_EVENT, ["text": text])
  }

  internal func onStatement(statement: SpeechStatement) {
    emit(Self.STATEMENT_EVENT, statement.toMap())
  }
}
