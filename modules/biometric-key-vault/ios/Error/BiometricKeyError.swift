import Foundation

/**
 * Error types for BiometricKeyVault operations on iOS/iPadOS.
 *
 * ISOMORPHIC: Matches Android BiometricKeyException
 * - Both: code = "BIOMETRIC_KEY_ERROR"
 *
 * iOS/iPadOS SPECIFICITY:
 * - Swift enum with associated values
 * - code is computed property (switch-based)
 * - message is computed property (delegates to localizedDescription)
 */
public enum BiometricKeyError: Error {
  case keychainError(String)

  /**
   * Error code for JavaScript/TypeScript compatibility
   */
  public var code: String {
    return "BIOMETRIC_KEY_ERROR"
  }

  /**
   * Error message for JavaScript/TypeScript compatibility
   */
  public var message: String {
    return localizedDescription
  }

  public var localizedDescription: String {
    switch self {
    case .keychainError(let message):
      return "Keychain error: \(message)"
    }
  }
}
