package expo.modules.biometrickeyvault.Exception

/**
 * Exception thrown during biometric key operations.
 *
 * ISOMORPHIC: Matches iOS BiometricKeyError
 * - Both: code = "BIOMETRIC_KEY_ERROR"
 */
class BiometricKeyException(message: String, cause: Throwable? = null) : Exception(message, cause) {
  val code: String = "BIOMETRIC_KEY_ERROR"
}
