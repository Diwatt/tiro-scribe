import CryptoKit
import Foundation
import LocalAuthentication

/**
 * Prompt-authenticated AES-GCM operations under the biometric wrapping keys
 * on iOS/iPadOS.
 *
 * IOS SPECIFICITY:
 * - LAContext evaluates the device-owner biometric policy before the
 *   Keychain read, and the same context authorizes that read
 * - A user cancellation throws an error whose message contains "canceled"
 *   for the JS fallback classification, mirroring the BiometricPrompt
 *   mapping on Android
 * - The cancel title has no LAContext equivalent and is ignored
 *
 * Depends on KeyManager for key storage; holds no key material itself.
 */
class BiometricCipher {
  private let keyManager: KeyManager

  internal init(keyManager: KeyManager) {
    self.keyManager = keyManager
  }

  /** Encrypts [plaintext] under the gated key of [alias] after the biometric
   * prompt. Returns base64(nonce || ciphertext || tag). */
  internal func encrypt(alias: String, plaintext: String, promptTitle: String, cancelTitle: String) async throws -> String {
    return try await runAfterBiometricPrompt(promptTitle: promptTitle, cancelTitle: cancelTitle) { context in
      let key = try keyManager.getBiometricKey(alias: alias, context: context)
      let sealedBox = try AES.GCM.seal(Data(plaintext.utf8), using: key)
      guard let combined = sealedBox.combined else {
        throw BiometricKeyError.keychainError("Failed to seal biometric ciphertext")
      }

      return combined.base64EncodedString()
    }
  }

  /** Decrypts an [encrypt] payload after the biometric prompt. */
  internal func decrypt(alias: String, ciphertextBase64: String, promptTitle: String, cancelTitle: String) async throws -> String {
    guard let combined = Data(base64Encoded: ciphertextBase64) else {
      throw BiometricKeyError.keychainError("Invalid biometric ciphertext")
    }

    return try await runAfterBiometricPrompt(promptTitle: promptTitle, cancelTitle: cancelTitle) { context in
      let key = try keyManager.getBiometricKey(alias: alias, context: context)
      let sealedBox = try AES.GCM.SealedBox(combined: combined)
      let plaintext = try AES.GCM.open(sealedBox, using: key)

      return String(decoding: plaintext, as: UTF8.self)
    }
  }

  /** Shows the biometric prompt, then runs [block] with the authenticated
   * context once it authenticates. A user cancellation throws an error whose
   * message contains "canceled" for the JS fallback classification, mirroring
   * the BiometricPrompt mapping on Android. */
  private func runAfterBiometricPrompt<T>(promptTitle: String, cancelTitle: String, block: (LAContext) async throws -> T) async throws -> T {
    let context = LAContext()
    do {
      let authenticated = try await context.evaluatePolicy(
        .deviceOwnerAuthenticationWithBiometrics,
        localizedReason: promptTitle
      )
      guard authenticated else {
        throw BiometricKeyError.keychainError("Biometric prompt canceled")
      }
    } catch let error as LAError {
      if error.code == .userCancel || error.code == .systemCancel || error.code == .appCancel {
        throw BiometricKeyError.keychainError("Biometric prompt canceled")
      }
      throw BiometricKeyError.keychainError("Biometric prompt failed: \(error.localizedDescription)")
    } catch let error as BiometricKeyError {
      throw error
    } catch {
      throw BiometricKeyError.keychainError("Biometric prompt failed: \(error.localizedDescription)")
    }

    return try await block(context)
  }
}
