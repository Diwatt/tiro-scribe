package expo.modules.biometrickeyvault

import android.app.Activity
import android.hardware.biometrics.BiometricPrompt
import android.os.CancellationSignal
import expo.modules.biometrickeyvault.Exception.BiometricKeyException
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Prompt-authenticated AES-GCM operations under the biometric wrapping keys
 * on Android.
 *
 * ANDROID SPECIFICITY:
 * - The framework biometric prompt is bound to the cipher (CryptoObject):
 *   authentication unlocks the cipher, the key itself never leaves the
 *   AndroidKeyStore
 * - A user cancellation throws an exception whose message contains
 *   "canceled" for the JS fallback classification, mirroring the LAError
 *   mapping on iOS
 * - The cancel title labels the prompt negative button
 *
 * Depends on KeyManager for key storage; holds no key material itself.
 */
class BiometricCipher(
  private val keyManager: KeyManagerInterface,
  private val activityProvider: () -> Activity?
) {
  /** Encrypts [plaintext] under the gated key of [alias] after the biometric
   * prompt. Returns base64(iv || ciphertext || tag). */
  internal suspend fun encrypt(alias: String, plaintext: String, promptTitle: String, cancelTitle: String): String {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, keyManager.getBiometricKey(alias))

    return runAfterBiometricPrompt(cipher, promptTitle, cancelTitle) { activeCipher ->
      val ciphertext = activeCipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
      Base64.getEncoder().encodeToString(activeCipher.iv + ciphertext)
    }
  }

  /** Decrypts an [encrypt] payload after the biometric prompt. */
  internal suspend fun decrypt(alias: String, ciphertextBase64: String, promptTitle: String, cancelTitle: String): String {
    val combined = try {
      Base64.getDecoder().decode(ciphertextBase64)
    } catch (error: IllegalArgumentException) {
      throw BiometricKeyException("Invalid biometric ciphertext", error)
    }
    if (combined.size <= 12) {
      throw BiometricKeyException("Invalid biometric ciphertext")
    }

    val iv = combined.copyOfRange(0, 12)
    val ciphertext = combined.copyOfRange(12, combined.size)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, keyManager.getBiometricKey(alias), GCMParameterSpec(128, iv))

    return runAfterBiometricPrompt(cipher, promptTitle, cancelTitle) { activeCipher ->
      String(activeCipher.doFinal(ciphertext), Charsets.UTF_8)
    }
  }

  /** Shows the biometric prompt, then runs [block] with [cipher] once it
   * authenticates. A user cancellation throws an exception whose message
   * contains "canceled" for the JS fallback classification, mirroring the
   * LAError mapping on iOS. */
  private suspend fun <T> runAfterBiometricPrompt(cipher: Cipher, promptTitle: String, cancelTitle: String, block: (Cipher) -> T): T {
    val activity = activityProvider()
      ?: throw BiometricKeyException("No foreground activity for biometric prompt")

    return suspendCancellableCoroutine { continuation ->
      try {
        val prompt = BiometricPrompt.Builder(activity)
        .setTitle(promptTitle)
        .setNegativeButton(cancelTitle, activity.mainExecutor) { _, _ ->
          if (continuation.isActive) {
            continuation.resumeWithException(Exception("Biometric prompt canceled"))
          }
        }
        .build()

        prompt.authenticate(
        BiometricPrompt.CryptoObject(cipher),
        CancellationSignal(),
        activity.mainExecutor,
        object : BiometricPrompt.AuthenticationCallback() {
          override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
            try {
              continuation.resume(block(cipher))
            } catch (error: Exception) {
              continuation.resumeWithException(error)
            }
          }

          override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
            if (!continuation.isActive) {
              return
            }
            // Framework error codes: 5 = ERROR_CANCELED, 10 = ERROR_USER_CANCELED,
            // 13 = ERROR_NEGATIVE_BUTTON (not exposed on the compile-time stub).
            if (errorCode == 5 || errorCode == 10 || errorCode == 13) {
              continuation.resumeWithException(Exception("Biometric prompt canceled"))
            } else {
              continuation.resumeWithException(Exception("Biometric prompt failed: $errorCode: $errString"))
            }
          }
        }
        )
      } catch (error: Exception) {
        // authenticate() can throw synchronously (missing USE_BIOMETRIC permission, no hardware):
        // surface it as a prompt failure instead of crashing the coroutine builder.
        if (continuation.isActive) {
          continuation.resumeWithException(error)
        }
      }
    }
  }
}
