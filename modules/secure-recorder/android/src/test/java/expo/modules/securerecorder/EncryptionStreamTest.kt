package expo.modules.securerecorder

import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.File
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Unit tests for EncryptionStream
 * Tests buffered AES-256-GCM encryption strategy with the v2 envelope format
 * (wrapped data key in the header, software DEK, AAD-bound blocks, flagged
 * empty terminator). Matches iOS EncryptionStreamTests structure and behavior.
 */
class EncryptionStreamTest {

  private lateinit var kek: SecretKey
  private lateinit var outputFile: File
  private lateinit var encryptionStream: EncryptionStream

  private val v2HeaderLength =
    SealedAudioBlock.HEADER_LENGTH + SealedAudioBlock.SIZE_HEADER_LENGTH + (12 + 32 + 16)
  private val terminatorLength = SealedAudioBlock.SIZE_HEADER_LENGTH + SealedAudioBlock.MINIMUM_SIZE

  private fun blockLength(plaintextSize: Int): Int =
    SealedAudioBlock.SIZE_HEADER_LENGTH + SealedAudioBlock.NONCE_LENGTH + plaintextSize + SealedAudioBlock.TAG_LENGTH

  @Before
  fun setup() {
    val keyGenerator = KeyGenerator.getInstance("AES")
    keyGenerator.init(256)
    kek = keyGenerator.generateKey()

    val tempDir = System.getProperty("java.io.tmpdir")
    outputFile = File(tempDir, "test_encryption_${System.currentTimeMillis()}.dat")

    encryptionStream = EncryptionStream(kek, outputFile)
  }

  @After
  fun tearDown() {
    try {
      encryptionStream.close()
    } catch (e: Exception) {
      // Ignore
    }

    outputFile.delete()
  }

  @Test
  fun `plaintext byte count tracks every written byte across chunk boundaries and close`() {
    encryptionStream.initialize()
    assertEquals(0L, encryptionStream.getPlaintextByteCount())

    encryptionStream.write(ByteArray(700) { 0x11 })
    encryptionStream.write(ByteArray(700) { 0x22 })
    assertEquals("Bytes still buffered count as written", 1400L, encryptionStream.getPlaintextByteCount())

    encryptionStream.close()
    assertEquals(1400L, encryptionStream.getPlaintextByteCount())
  }

  @Test
  fun `initialize creates output file with the v2 header`() {
    assertFalse("File should not exist initially", outputFile.exists())

    encryptionStream = EncryptionStream(kek, outputFile)
    encryptionStream.initialize()

    assertTrue("File should be created after initialization", outputFile.exists())
    assertEquals(
      "Header should carry magic, version, uuid and the wrapped data key",
      v2HeaderLength.toLong(),
      outputFile.length()
    )
    val magic = outputFile.readBytes().copyOfRange(0, SealedAudioBlock.MAGIC.size)
    assertTrue("File should start with the v2 magic", magic.contentEquals(SealedAudioBlock.MAGIC))
  }

  @Test
  fun `write encrypts data correctly`() {
    val plaintext = "Hello, World!".toByteArray()

    encryptionStream.initialize()
    encryptionStream.write(plaintext)
    encryptionStream.close()

    val fileBytes = outputFile.readBytes()

    // v2 header + the flagged final data block (close seals the buffer as last)
    val expectedSize = v2HeaderLength + blockLength(plaintext.size)
    assertEquals("File should contain header + flagged data block", expectedSize, fileBytes.size)

    assertFalse(
      "File should not contain plaintext",
      String(fileBytes, Charsets.US_ASCII).contains("Hello")
    )
  }

  @Test
  fun `write throws when not initialized`() {
    val plaintext = "test".toByteArray()

    val exception = org.junit.Assert.assertThrows(IllegalStateException::class.java) {
      encryptionStream.write(plaintext)
    }
    org.junit.Assert.assertEquals("Encryption stream not initialized", exception.message)
  }

  @Test
  fun `flush before initialization is a no-op and does not create the file`() {
    encryptionStream.flush()

    assertFalse("File should not exist after an early flush", outputFile.exists())
  }

  @Test
  fun `close before initialization is a no-op and does not create the file`() {
    encryptionStream.close()

    assertFalse("File should not exist after an early close", outputFile.exists())
  }

  @Test
  fun `encrypted data can be decrypted successfully`() {
    val plaintext = "This is a secret message!".toByteArray()

    encryptionStream.initialize()
    encryptionStream.write(plaintext)
    encryptionStream.close()

    val manager = StreamDecryptionManager(kek, outputFile)
    val dataChunk = manager.readNext()
    val after = manager.readNext()

    assertTrue(dataChunk != null)
    assertArrayEquals("Decrypted data should match original plaintext", plaintext, dataChunk!!.data)
    assertTrue("close() flags the final data block", dataChunk!!.isLast)
    assertEquals("The reader is exhausted after the flagged block", null, after)
    assertEquals("A file closed normally reads back clean", RecoveryStatus.Clean, manager.recoveryStatus())
  }

  @Test
  fun `multiple writes create multiple sealed blocks`() {
    val chunkSize = 16 * 1024
    val chunk1 = ByteArray(chunkSize) { 1 }
    val chunk2 = ByteArray(chunkSize) { 2 }
    val chunk3 = ByteArray(chunkSize) { 3 }

    encryptionStream.initialize()
    encryptionStream.write(chunk1)
    encryptionStream.write(chunk2)
    encryptionStream.write(chunk3)
    encryptionStream.close()

    val fileBytes = outputFile.readBytes()
    val expectedSize = v2HeaderLength + blockLength(chunk1.size) + blockLength(chunk2.size) +
      blockLength(chunk3.size) + terminatorLength
    assertEquals("File should contain header + three sealed blocks + terminator", expectedSize, fileBytes.size)

    val manager = StreamDecryptionManager(kek, outputFile)
    val decryptedChunks = mutableListOf<ByteArray>()
    while (true) {
      val chunk = manager.readNext() ?: break
      if (chunk.data.isNotEmpty()) {
        decryptedChunks.add(chunk.data)
      }
    }

    assertEquals(3, decryptedChunks.size)
    assertArrayEquals(chunk1, decryptedChunks[0])
    assertArrayEquals(chunk2, decryptedChunks[1])
    assertArrayEquals(chunk3, decryptedChunks[2])
  }

  @Test
  fun `close on a chunk boundary writes the empty flagged terminator`() {
    val chunkSize = 16 * 1024
    val chunk = ByteArray(chunkSize) { 9 }

    encryptionStream.initialize()
    encryptionStream.write(chunk)
    encryptionStream.close()

    val fileBytes = outputFile.readBytes()
    val expectedSize = v2HeaderLength + blockLength(chunkSize) + terminatorLength
    assertEquals(
      "An audio stream ending exactly on a block boundary still carries the empty flagged terminator",
      expectedSize, fileBytes.size
    )

    val manager = StreamDecryptionManager(kek, outputFile)
    val dataChunk = manager.readNext()
    assertArrayEquals(chunk, dataChunk!!.data)
    assertFalse(dataChunk!!.isLast)
    val terminator = manager.readNext()
    assertTrue(terminator!!.isLast)
    assertEquals(0, terminator!!.data.size)
    assertEquals(RecoveryStatus.Clean, manager.recoveryStatus())
  }

  @Test
  fun `close can be called multiple times safely`() {
    encryptionStream.initialize()
    encryptionStream.write("test".toByteArray())

    encryptionStream.close()
    encryptionStream.close()
    encryptionStream.close()

    // One flagged data block only, never duplicated by extra closes
    val expectedSize = v2HeaderLength + blockLength(4)
    assertEquals(expectedSize.toLong(), outputFile.length())
  }

  @Test
  fun `each chunk has unique IV`() {
    val chunkSize = 16 * 1024
    val chunk1 = ByteArray(chunkSize) { 1 }
    val chunk2 = ByteArray(chunkSize) { 2 }

    encryptionStream.initialize()
    encryptionStream.write(chunk1)
    encryptionStream.write(chunk2)
    encryptionStream.close()

    val fileBytes = outputFile.readBytes()

    fun ivAt(offset: Int): ByteArray = fileBytes.copyOfRange(offset, offset + 12)

    val firstBlockOffset = v2HeaderLength
    val iv1 = ivAt(firstBlockOffset + SealedAudioBlock.SIZE_HEADER_LENGTH)
    val secondBlockOffset = firstBlockOffset + blockLength(chunk1.size)
    val iv2 = ivAt(secondBlockOffset + SealedAudioBlock.SIZE_HEADER_LENGTH)

    assertFalse("Each flushed chunk should have a unique IV", iv1.contentEquals(iv2))
  }

  @Test
  fun `flush writes buffered data to disk`() {
    val smallChunk = ByteArray(1024) { 7 } // 1KB, well below 16KB threshold

    encryptionStream.initialize()
    encryptionStream.write(smallChunk)

    // Below threshold: only the v2 header is on disk
    assertEquals("Only the v2 header should be present before flushing threshold", v2HeaderLength.toLong(), outputFile.length())

    encryptionStream.flush()

    val fileBytes = outputFile.readBytes()
    assertEquals(
      "Header + one unflagged data block after flush",
      v2HeaderLength + blockLength(smallChunk.size), fileBytes.size
    )
  }

  @Test
  fun `flush can be called multiple times safely`() {
    val smallChunk = ByteArray(1024) { 7 }

    encryptionStream.initialize()
    encryptionStream.write(smallChunk)
    encryptionStream.flush()
    encryptionStream.flush()
    encryptionStream.flush()

    val fileBytes = outputFile.readBytes()
    val expectedSize = v2HeaderLength + blockLength(smallChunk.size)
    assertEquals("Repeated flushes must not duplicate the block", expectedSize, fileBytes.size)
  }

  @Test
  fun `data is only written after threshold or close`() {
    val smallChunk = ByteArray(1024) { 7 } // 1KB, well below 16KB threshold

    encryptionStream.initialize()
    encryptionStream.write(smallChunk)

    assertEquals("Only the v2 header should be present before close", v2HeaderLength.toLong(), outputFile.length())

    encryptionStream.close()
    assertTrue("File should contain the data block and terminator after close", outputFile.length() > v2HeaderLength)
  }

  @Test
  fun `pause and resume preserve the full audio`() {
    val firstHalf = ByteArray(8 * 1024) { 3 }
    val secondHalf = ByteArray(8 * 1024) { 4 }

    encryptionStream.initialize()
    encryptionStream.write(firstHalf)
    encryptionStream.flush() // pause: unflagged block

    encryptionStream.write(secondHalf)
    encryptionStream.close() // resume then stop

    val manager = StreamDecryptionManager(kek, outputFile)
    val pulled = mutableListOf<ByteArray>()
    while (true) {
      val chunk = manager.readNext() ?: break
      if (chunk.data.isNotEmpty()) {
        pulled.add(chunk.data)
      }
    }

    assertEquals("Pause flush + close flush give two data blocks", 2, pulled.size)
    assertArrayEquals(firstHalf, pulled[0])
    assertArrayEquals(secondHalf, pulled[1])
    assertEquals(RecoveryStatus.Clean, manager.recoveryStatus())
  }
}
