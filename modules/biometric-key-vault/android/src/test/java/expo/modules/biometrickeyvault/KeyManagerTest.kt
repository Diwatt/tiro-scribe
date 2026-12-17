package expo.modules.biometrickeyvault

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.runs
import io.mockk.slot
import io.mockk.verify
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Unit tests for the biometric KeyManager.
 *
 * NOTE: Robolectric does not provide a real AndroidKeyStore provider (it requires the
 * native keystore daemon), so the KeyStore/KeyGenerator providers are injected as seams
 * and the key generation spec is asserted against the real framework implementation.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class KeyManagerTest {

  private lateinit var keyStore: KeyStore
  private lateinit var keyGenerator: KeyGenerator
  private lateinit var existingKey: SecretKey
  private lateinit var generatedKey: SecretKey
  private lateinit var keyManager: KeyManager

  @Before
  fun setup() {
    existingKey = newAesKey()
    generatedKey = newAesKey()
    keyStore = mockk(relaxed = true)
    keyGenerator = mockk(relaxed = true)
    keyManager = KeyManager(
      context = mockk(relaxed = true),
      keyStoreProvider = { keyStore },
      keyGeneratorProvider = { keyGenerator }
    )
  }

  @Test
  fun `createBiometricKey requires strong biometric authentication and enrollment invalidation`() {
    every { keyStore.containsAlias("test_alias") } returns false
    val specSlot = slot<KeyGenParameterSpec>()
    every { keyGenerator.init(capture(specSlot)) } just runs
    every { keyGenerator.generateKey() } returns generatedKey

    keyManager.createBiometricKey("test_alias")

    val spec = specSlot.captured
    assertEquals("test_alias", spec.keystoreAlias)
    assertEquals(256, spec.keySize)
    assertEquals(
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
      spec.purposes
    )
    assertTrue(spec.isUserAuthenticationRequired)
    assertTrue(spec.isInvalidatedByBiometricEnrollment)
  }

  @Test
  fun `createBiometricKey replaces an existing entry under the alias`() {
    every { keyStore.containsAlias("test_alias") } returns true
    every { keyGenerator.generateKey() } returns generatedKey

    keyManager.createBiometricKey("test_alias")

    verify(exactly = 1) { keyStore.deleteEntry("test_alias") }
    verify(exactly = 1) { keyGenerator.generateKey() }
  }

  @Test
  fun `getBiometricKey returns the stored secret key`() {
    val entry = mockk<KeyStore.SecretKeyEntry> {
      every { secretKey } returns existingKey
    }
    every { keyStore.getEntry("test_alias", null) } returns entry

    assertEquals(existingKey, keyManager.getBiometricKey("test_alias"))
  }

  @Test
  fun `deleteKey removes the entry only when present`() {
    every { keyStore.containsAlias("test_alias") } returns true
    every { keyStore.containsAlias("other_alias") } returns false

    keyManager.deleteKey("test_alias")
    keyManager.deleteKey("other_alias")

    verify(exactly = 1) { keyStore.deleteEntry("test_alias") }
    verify(exactly = 0) { keyStore.deleteEntry("other_alias") }
  }

  private fun newAesKey(): SecretKey {
    val generator = KeyGenerator.getInstance("AES")
    generator.init(256)
    return generator.generateKey()
  }
}
