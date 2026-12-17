package expo.modules.biometrickeyvault

import expo.modules.biometrickeyvault.Exception.BiometricKeyException
import io.mockk.every
import io.mockk.mockk
import java.util.Base64
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Unit tests for BiometricCipher.
 *
 * The prompt-authenticated happy paths need a real activity and biometric
 * hardware, so they are covered on device; these tests pin every branch that
 * resolves (or rejects) before the prompt is shown.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BiometricCipherTest {

  private lateinit var keyManager: KeyManagerInterface
  private lateinit var biometricCipher: BiometricCipher

  @Before
  fun setup() {
    keyManager = mockk(relaxed = true)
    biometricCipher = BiometricCipher(keyManager = keyManager, activityProvider = { null })
  }

  @Test
  fun `decrypt rejects a malformed base64 payload before any prompt`() {
    assertThrows(BiometricKeyException::class.java) {
      runBlocking { biometricCipher.decrypt("test_alias", "!!!not-base64!!!", "title", "cancel") }
    }
  }

  @Test
  fun `decrypt rejects a payload too short to carry an iv`() {
    val tooShort = Base64.getEncoder().encodeToString(ByteArray(12))

    assertThrows(BiometricKeyException::class.java) {
      runBlocking { biometricCipher.decrypt("test_alias", tooShort, "title", "cancel") }
    }
  }

  @Test
  fun `encrypt propagates the missing key error before any prompt`() {
    every { keyManager.getBiometricKey("test_alias") } throws BiometricKeyException("Biometric key not found for alias")

    assertThrows(BiometricKeyException::class.java) {
      runBlocking { biometricCipher.encrypt("test_alias", "db-key", "title", "cancel") }
    }
  }

  @Test
  fun `decrypt propagates the missing key error before any prompt`() {
    val payload = Base64.getEncoder().encodeToString(ByteArray(20))
    every { keyManager.getBiometricKey("test_alias") } throws BiometricKeyException("Biometric key not found for alias")

    assertThrows(BiometricKeyException::class.java) {
      runBlocking { biometricCipher.decrypt("test_alias", payload, "title", "cancel") }
    }
  }
}
