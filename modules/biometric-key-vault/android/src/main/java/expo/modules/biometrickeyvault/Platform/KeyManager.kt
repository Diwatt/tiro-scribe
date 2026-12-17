package expo.modules.biometrickeyvault

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import expo.modules.biometrickeyvault.Exception.BiometricKeyException
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Key management for the biometric wrapping keys on Android.
 *
 * ANDROID SPECIFICITY:
 * - Uses AndroidKeyStore (hardware-backed when available on supported devices)
 * - Keys require strong biometric authentication for every cipher use and are
 *   permanently invalidated when the biometric enrollment changes
 * - Returns SecretKey objects for javax.crypto.Cipher compatibility
 *
 * Storage only: the prompt-authenticated cipher operations live in
 * BiometricCipher, which depends on this class.
 */
class KeyManager(
  private val context: Context,
  private val keyStoreProvider: () -> KeyStore = { KeyStore.getInstance("AndroidKeyStore") },
  private val keyGeneratorProvider: () -> KeyGenerator = {
    KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
  }
) : KeyManagerInterface {
  /**
   * Generates a user-presence-gated key under [alias], replacing any previous
   * entry. Every use requires strong biometric authentication, and the key is
   * permanently invalidated when the biometric enrollment changes.
   */
  override fun createBiometricKey(alias: String) {
    deleteKey(alias)

    val keyGenerator = keyGeneratorProvider()
    val keyGenParameterSpec = KeyGenParameterSpec.Builder(
      alias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setUserAuthenticationRequired(true)
      .setInvalidatedByBiometricEnrollment(true)
      .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
      .build()

    keyGenerator.init(keyGenParameterSpec)
    keyGenerator.generateKey()
  }

  /** The gated key stored under [alias], or an error when absent. */
  override fun getBiometricKey(alias: String): SecretKey {
    val keyStore = keyStoreProvider()
    keyStore.load(null)
    val entry = keyStore.getEntry(alias, null) as? KeyStore.SecretKeyEntry

    return entry?.secretKey ?: throw BiometricKeyException("Biometric key not found for alias")
  }

  /** Deletes the gated key entry under [alias] if present. */
  override fun deleteKey(alias: String) {
    val keyStore = keyStoreProvider()
    keyStore.load(null)
    if (keyStore.containsAlias(alias)) {
      keyStore.deleteEntry(alias)
    }
  }
}
