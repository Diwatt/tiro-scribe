import Foundation

/** Failure of the on-device speech module, carrying a shared stable code for
 * the JS side. */
internal struct SpeechException: Error, LocalizedError {
  internal let message: String
  internal let code: SpeechErrorCode

  internal var errorDescription: String? {
    return message
  }
}
