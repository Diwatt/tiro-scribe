import CryptoKit
import Foundation
import LocalAuthentication
import Security

/**
 * Key management for the biometric wrapping keys on iOS/iPadOS.
 *
 * iOS/iPadOS SPECIFICITY:
 * - Uses Keychain (Secure Enclave when available on supported devices)
 * - Keys require biometric authentication for every read and are bound to
 *   the current biometric set (`.biometryCurrentSet`): enrolling a new
 *   biometric permanently invalidates them
 * - Returns SymmetricKey for CryptoKit compatibility
 *
 * Storage only: the prompt-authenticated cipher operations live in
 * BiometricCipher, which depends on this class.
 */
class KeyManager {
  private let servicePrefix = "expo.modules.biometrickeyvault"

  /**
   * Generates a user-presence-gated key under [alias], replacing any previous
   * entry. Every use requires strong biometric authentication, and the key is
   * permanently invalidated when the biometric enrollment changes.
   */
  internal func createBiometricKey(alias: String) throws {
    deleteKey(alias: alias)

    var accessControlError: Unmanaged<CFError>?
    guard let accessControl = SecAccessControlCreateWithFlags(
      nil,
      kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      .biometryCurrentSet,
      &accessControlError
    ) else {
      throw BiometricKeyError.keychainError("Failed to create biometric access control")
    }

    let key = SymmetricKey(size: .bits256)
    let keyData = key.withUnsafeBytes { Data($0) }
    let addQuery: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: servicePrefix,
      kSecAttrAccount as String: alias,
      kSecValueData as String: keyData,
      kSecAttrAccessControl as String: accessControl
    ]

    let status = SecItemAdd(addQuery as CFDictionary, nil)
    guard status == errSecSuccess else {
      throw BiometricKeyError.keychainError("Failed to store biometric key: \(status)")
    }
  }

  /** The gated key stored under [alias], read through the already-evaluated
   * [context], or an error when absent. */
  internal func getBiometricKey(alias: String, context: LAContext) throws -> SymmetricKey {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: servicePrefix,
      kSecAttrAccount as String: alias,
      kSecReturnData as String: true,
      kSecUseAuthenticationContext as String: context
    ]

    var result: AnyObject?
    let status = SecItemCopyMatching(query as CFDictionary, &result)
    guard status == errSecSuccess, let data = result as? Data, data.count == 32 else {
      throw BiometricKeyError.keychainError("Biometric key not found for alias")
    }

    return SymmetricKey(data: data)
  }

  /** Deletes the gated key entry under [alias] if present. */
  internal func deleteKey(alias: String) {
    let deleteQuery: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: servicePrefix,
      kSecAttrAccount as String: alias
    ]
    SecItemDelete(deleteQuery as CFDictionary)
  }
}
