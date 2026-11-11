package expo.modules.securerecorder

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Key management for encryption key operations on Android
 *
 * Manages encryption keys stored in AndroidKeyStore. Generates new keys or retrieves
 * existing ones. Keys are accessible after first device unlock, crucial for background processing.
 *
 * ANDROID SPECIFICITY:
 * - Uses AndroidKeyStore (hardware-backed when available on supported devices)
 * - Keys are usable while the device is locked too (decision 08/11, option B):
 *   night processing on charger never waits for an unlock. The hardware key
 *   only wraps per-file data keys (cf. DekEnvelope), never audio-sized data
 * - Returns SecretKey object for javax.crypto.Cipher compatibility
 * - Uses KeyGenerator for key generation
 */
class KeyManager(
  private val context: Context,
  private val keyStoreProvider: () -> KeyStore = { KeyStore.getInstance("AndroidKeyStore") },
  private val keyGeneratorProvider: () -> KeyGenerator = {
    KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
  }
) : KeyManagerInterface {
  override fun getOrCreateKey(alias: String): SecretKey {
    val keyStore = keyStoreProvider()
    keyStore.load(null)

    // Try to get existing key
    if (keyStore.containsAlias(alias)) {
      val entry = keyStore.getEntry(alias, null) as? KeyStore.SecretKeyEntry
      if (entry != null) {
        return entry.secretKey
      }
    }

    // Generate new key if it doesn't exist
    val keyGenerator = keyGeneratorProvider()
    val keyGenParameterSpec = KeyGenParameterSpec.Builder(
      alias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setUserAuthenticationRequired(false)
      .build()

    keyGenerator.init(keyGenParameterSpec)
    return keyGenerator.generateKey()
  }
}
