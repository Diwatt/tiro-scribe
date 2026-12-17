import ExpoModulesCore
import Foundation

/**
 * Expo module for the vault biometric slot on iOS/iPadOS.
 *
 * ISOMORPHIC: matches Android BiometricKeyVaultModule method for method - the
 * same wiring over the same isomorphic collaborators (KeyManager for storage,
 * BiometricCipher for the prompted operations):
 * - createKey: KeyManager.createBiometricKey (gated key generation)
 * - wrap: BiometricCipher.encrypt (prompt-authenticated, base64(nonce || ct || tag))
 * - unwrap: BiometricCipher.decrypt (prompt-authenticated)
 * - deleteKey: KeyManager.deleteKey
 *
 * IOS SPECIFICITY: LAContext evaluates the device-owner biometric policy
 * before the Keychain read inside the platform BiometricCipher; the wrapping
 * key never leaves the Keychain. A user cancellation throws an error whose
 * message contains "canceled" so JavaScript can fall back to the master
 * password silently.
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; the behavior lives in the platform KeyManager and BiometricCipher.
 */
public class BiometricKeyVaultModule: Module {
  private lazy var keyManager: KeyManager = { KeyManager() }()

  private lazy var biometricCipher: BiometricCipher = { BiometricCipher(keyManager: keyManager) }()

  public func definition() -> ModuleDefinition {
    Name("BiometricKeyVault")

    AsyncFunction("createKey") { (alias: String) -> Void in
      try self.keyManager.createBiometricKey(alias: alias)
    }

    AsyncFunction("wrap") { (alias: String, plaintext: String, promptTitle: String, cancelTitle: String) -> String in
      return try await self.biometricCipher.encrypt(alias: alias, plaintext: plaintext, promptTitle: promptTitle, cancelTitle: cancelTitle)
    }

    AsyncFunction("unwrap") { (alias: String, ciphertextBase64: String, promptTitle: String, cancelTitle: String) -> String in
      return try await self.biometricCipher.decrypt(alias: alias, ciphertextBase64: ciphertextBase64, promptTitle: promptTitle, cancelTitle: cancelTitle)
    }

    AsyncFunction("deleteKey") { (alias: String) -> Void in
      self.keyManager.deleteKey(alias: alias)
    }
  }
}
