package expo.modules.biometrickeyvault

import android.app.Activity
import android.content.Context
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Expo module for the vault biometric slot on Android.
 *
 * ISOMORPHIC: matches iOS BiometricKeyVaultModule method for method - the same
 * wiring over the same isomorphic collaborators (KeyManager for storage,
 * BiometricCipher for the prompted operations):
 * - createKey: KeyManager.createBiometricKey (gated key generation)
 * - wrap: BiometricCipher.encrypt (prompt-authenticated, base64(iv || ct || tag))
 * - unwrap: BiometricCipher.decrypt (prompt-authenticated)
 * - deleteKey: KeyManager.deleteKey
 *
 * ANDROID SPECIFICITY: the framework biometric prompt is bound to the cipher
 * inside the platform BiometricCipher; the wrapping key never leaves the
 * AndroidKeyStore. A user cancellation rejects with a message containing
 * "canceled" so JavaScript can fall back to the master password silently.
 *
 * READING: the ModuleDefinition body is Expo's declarative DSL and delegates
 * only; the behavior lives in the platform KeyManager and BiometricCipher.
 */
class BiometricKeyVaultModule(
  // SAFETY: test seam - production resolves the react context from appContext (Expo)
  private val injectedContext: Context? = null,
  internal val keyManagerFactory: (Context) -> KeyManagerInterface = { context -> KeyManager(context) }
) : Module() {
  private val context: Context
    get() = injectedContext
      ?: (appContext.reactContext ?: throw IllegalStateException("ReactContext not available"))

  private val activityProvider: () -> Activity? = { appContext.currentActivity }
  private val keyManager: KeyManagerInterface by lazy { keyManagerFactory(context) }
  private val biometricCipher: BiometricCipher by lazy { BiometricCipher(keyManager, activityProvider) }

  override fun definition() = ModuleDefinition {
    Name("BiometricKeyVault")

    AsyncFunction("createKey") { alias: String ->
      keyManager.createBiometricKey(alias)
    }

    AsyncFunction("wrap").Coroutine<String, String, String, String, String> { alias: String, plaintext: String, promptTitle: String, cancelTitle: String ->
      biometricCipher.encrypt(alias, plaintext, promptTitle, cancelTitle)
    }

    AsyncFunction("unwrap").Coroutine<String, String, String, String, String> { alias: String, ciphertextBase64: String, promptTitle: String, cancelTitle: String ->
      biometricCipher.decrypt(alias, ciphertextBase64, promptTitle, cancelTitle)
    }

    AsyncFunction("deleteKey") { alias: String ->
      keyManager.deleteKey(alias)
    }
  }
}
