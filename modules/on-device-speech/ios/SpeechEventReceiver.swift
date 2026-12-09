import Foundation

/** What the engine reports to the session: hypotheses, finalized statements,
 * failures and the single end. */
internal protocol SpeechEventReceiver: AnyObject, Sendable {
  func onEnd()

  func onError(code: SpeechErrorCode, message: String)

  func onPartial(text: String)

  func onStatement(statement: SpeechStatement)
}
