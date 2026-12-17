package expo.modules.biometrickeyvault

import javax.crypto.SecretKey

/**
 * Interface for biometric key manager operations (for testability).
 *
 * Allows mocking KeyManager in tests without requiring real AndroidKeyStore access.
 */
interface KeyManagerInterface {
  fun createBiometricKey(alias: String)
  fun getBiometricKey(alias: String): SecretKey
  fun deleteKey(alias: String)
}
