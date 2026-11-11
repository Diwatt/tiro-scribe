package expo.modules.securerecorder

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import javax.crypto.AEADBadTagException
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Unit tests for DekEnvelope: the hardware-held KEK seals a 32-byte per-file
 * data key; the AAD binds the wrapped key to one file identity and format.
 */
class DekEnvelopeTest {

  private lateinit var kek: SecretKey
  private lateinit var envelope: DekEnvelope
  private lateinit var aad: ByteArray

  @Before
  fun setup() {
    val keyGenerator = KeyGenerator.getInstance("AES")
    keyGenerator.init(256)
    kek = keyGenerator.generateKey()
    envelope = DekEnvelope(kek)
    aad = "TSV2".toByteArray(Charsets.US_ASCII) + byteArrayOf(2) + ByteArray(16) { 7 }
  }

  @Test
  fun `generateDataKey returns a 32-byte key`() {
    val dek = envelope.generateDataKey()

    assertEquals(32, dek.encoded.size)
  }

  @Test
  fun `generateDataKey returns a fresh key each call`() {
    val first = envelope.generateDataKey()
    val second = envelope.generateDataKey()

    org.junit.Assert.assertFalse(first.encoded.contentEquals(second.encoded))
  }

  @Test
  fun `wrap then unwrap round-trips the data key`() {
    val dek = envelope.generateDataKey()

    val wrapped = envelope.wrap(dek, aad)
    val opened = envelope.unwrap(wrapped, aad)

    assertArrayEquals(dek.encoded, opened.encoded)
  }

  @Test
  fun `wrapped key is 60 bytes with a unique IV each wrap`() {
    val dek = envelope.generateDataKey()

    val first = envelope.wrap(dek, aad)
    val second = envelope.wrap(dek, aad)

    // 12-byte IV + 32-byte key + 16-byte tag
    assertEquals(60, first.size)
    assertEquals(60, second.size)
    org.junit.Assert.assertFalse(
      "Each wrap must use a fresh IV",
      first.copyOfRange(0, 12).contentEquals(second.copyOfRange(0, 12))
    )
  }

  @Test
  fun `unwrap fails when the AAD differs`() {
    val dek = envelope.generateDataKey()
    val wrapped = envelope.wrap(dek, aad)
    val otherAad = "TSV2".toByteArray(Charsets.US_ASCII) + byteArrayOf(2) + ByteArray(16) { 8 }

    assertThrows(AEADBadTagException::class.java) {
      envelope.unwrap(wrapped, otherAad)
    }
  }

  @Test
  fun `unwrap fails with a foreign KEK`() {
    val dek = envelope.generateDataKey()
    val wrapped = envelope.wrap(dek, aad)

    val otherGenerator = KeyGenerator.getInstance("AES")
    otherGenerator.init(256)
    val foreignEnvelope = DekEnvelope(otherGenerator.generateKey())

    assertThrows(AEADBadTagException::class.java) {
      foreignEnvelope.unwrap(wrapped, aad)
    }
  }

  @Test
  fun `unwrap fails on a truncated wrapped key`() {
    val dek = envelope.generateDataKey()
    val wrapped = envelope.wrap(dek, aad)

    assertThrows(Exception::class.java) {
      envelope.unwrap(wrapped.copyOfRange(0, wrapped.size - 1), aad)
    }
  }

  @Test
  fun `unwrap rejects an undersized wrapped key`() {
    val exception = assertThrows(IllegalStateException::class.java) {
      envelope.unwrap(ByteArray(12), aad)
    }

    assertEquals("Wrapped data key is too short", exception.message)
  }
}
