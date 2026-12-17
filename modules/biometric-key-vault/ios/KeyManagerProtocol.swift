import CryptoKit
import Foundation
import LocalAuthentication

/**
 * Protocol for key manager operations (for testability).
 *
 * Allows mocking KeyManager in tests without requiring real Keychain access.
 */
internal protocol KeyManagerProtocol {
  func createBiometricKey(alias: String) throws
  func getBiometricKey(alias: String, context: LAContext) throws -> SymmetricKey
  func deleteKey(alias: String)
}

extension KeyManager: KeyManagerProtocol {}
