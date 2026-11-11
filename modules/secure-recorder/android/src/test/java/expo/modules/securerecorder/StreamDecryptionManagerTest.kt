package expo.modules.securerecorder

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.io.File
import javax.crypto.AEADBadTagException
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Tests for StreamDecryptionManager (v2 envelope format)
 *
 * Covers the pull cursor, the wrapped data key header, AAD-enforced block
 * integrity (reorder/tamper), and the recovery modes: torn tail ignored,
 * crash at a block boundary reported as interrupted, clean end reported clean.
 *
 * ISOMORPHIC: These tests mirror the iOS StreamDecryptionManagerTests
 * to ensure identical behavior across platforms.
 */
class StreamDecryptionManagerTest {

  private lateinit var tempDir: File
  private lateinit var kek: SecretKey

  @Before
  fun setUp() {
    tempDir = File(System.getProperty("java.io.tmpdir"), "secure-recorder-test-${System.currentTimeMillis()}")
    tempDir.mkdirs()

    val keyGen = KeyGenerator.getInstance("AES")
    keyGen.init(256)
    kek = keyGen.generateKey()
  }

  @After
  fun tearDown() {
    tempDir.deleteRecursively()
  }

  @Test
  fun testDecryptSingleChunk() {
    val testData = "Hello, World!".toByteArray()
    val encryptedFile = File(tempDir, "single_chunk.dat")
    writeV2File(encryptedFile, listOf(testData))

    val manager = StreamDecryptionManager(kek, encryptedFile)
    val dataChunk = manager.readNext()
    val terminator = manager.readNext()

    assertTrue(dataChunk != null)
    assertArrayEquals(testData, dataChunk!!.data)
    assertFalse("The terminator follows the data block", dataChunk!!.isLast)
    assertTrue(terminator != null)
    assertTrue(terminator!!.isLast)
    assertEquals(0, terminator!!.data.size)
    assertEquals(RecoveryStatus.Clean, manager.recoveryStatus())
  }

  @Test
  fun testDecryptMultipleChunks() {
    val chunks = listOf("Chunk 1", "Chunk 2", "Chunk 3")
    val encryptedFile = File(tempDir, "multiple_chunks.dat")
    writeV2File(encryptedFile, chunks.map { it.toByteArray() })

    val manager = StreamDecryptionManager(kek, encryptedFile)
    val pulled = mutableListOf<DecryptedChunk>()
    while (true) {
      val chunk = manager.readNext() ?: break
      pulled.add(chunk)
    }

    assertEquals("Three data blocks + the empty flagged terminator", 4, pulled.size)
    assertEquals("Chunk 1", String(pulled[0].data))
    assertEquals("Chunk 2", String(pulled[1].data))
    assertEquals("Chunk 3", String(pulled[2].data))
    assertFalse(pulled[0].isLast)
    assertFalse(pulled[1].isLast)
    assertFalse(pulled[2].isLast)
    assertTrue("The empty terminator is the flagged chunk", pulled[3].isLast)
    assertEquals(RecoveryStatus.Clean, manager.recoveryStatus())
  }

  @Test
  fun testUnsupportedFormatFailsExplicitly() {
    val encryptedFile = File(tempDir, "legacy_or_garbage.dat")
    encryptedFile.writeBytes("this is not a v2 audio file at all...".toByteArray())

    val manager = StreamDecryptionManager(kek, encryptedFile)
    try {
      manager.readNext()
      fail("Expected IllegalStateException for a missing v2 header")
    } catch (e: IllegalStateException) {
      assertEquals("Unsupported encrypted audio format (missing v2 header)", e.message)
    }
  }

  @Test
  fun testWrongKekFailsOnWrappedDataKey() {
    val testData = "Secret message".toByteArray()
    val encryptedFile = File(tempDir, "wrong_key.dat")
    writeV2File(encryptedFile, listOf(testData))

    val wrongKeyGen = KeyGenerator.getInstance("AES")
    wrongKeyGen.init(256)
    val wrongKek = wrongKeyGen.generateKey()

    val manager = StreamDecryptionManager(wrongKek, encryptedFile)
    try {
      manager.readNext()
      fail("Expected authentication failure while unwrapping the data key")
    } catch (e: AEADBadTagException) {
      // GCM authentication fails: the hardware KEK never accepted the foreign file
    }
  }

  @Test
  fun testTamperedBlockFailsAuthentication() {
    val encryptedFile = File(tempDir, "tampered.dat")
    writeV2File(encryptedFile, listOf("Chunk 1".toByteArray(), "Chunk 2".toByteArray()))

    val fileBytes = encryptedFile.readBytes()
    fileBytes[fileBytes.size - 4] = (fileBytes[fileBytes.size - 4].toInt() xor 0x01).toByte()
    encryptedFile.writeBytes(fileBytes)

    val manager = StreamDecryptionManager(kek, encryptedFile)
    try {
      while (true) {
        manager.readNext() ?: break
      }
      fail("Expected authentication failure on the tampered block")
    } catch (e: AEADBadTagException) {
      // corruption surfaces as a GCM authentication failure
    }
  }

  @Test
  fun testReorderedBlocksFailAuthentication() {
    val encryptedFile = File(tempDir, "reordered.dat")
    writeV2File(encryptedFile, listOf("Chunk 1".toByteArray(), "Chunk 2".toByteArray()))

    val fileBytes = encryptedFile.readBytes()
    val headerLength = 21 + 4 + 60
    val block1Length = 4 + 12 + "Chunk 1".length + 16
    val block1 = fileBytes.copyOfRange(headerLength, headerLength + block1Length)
    val block2 = fileBytes.copyOfRange(headerLength + block1Length, fileBytes.size - (4 + 28))
    val terminator = fileBytes.copyOfRange(fileBytes.size - (4 + 28), fileBytes.size)

    encryptedFile.writeBytes(fileBytes.copyOfRange(0, headerLength) + block2 + block1 + terminator)

    val manager = StreamDecryptionManager(kek, encryptedFile)
    try {
      manager.readNext()
      fail("Expected authentication failure on the reordered first block")
    } catch (e: AEADBadTagException) {
      // the block index in the AAD no longer matches: reordering is detected
    }
  }

  @Test
  fun testCrashMidBlockIgnoresTornTailAndReportsInterrupted() {
    val chunks = listOf("Chunk 1".toByteArray(), "Chunk 2".toByteArray())
    val encryptedFile = File(tempDir, "torn_tail.dat")
    writeV2File(encryptedFile, chunks)

    // Simulate a crash in the middle of writing the second data block:
    // v2 header (85) + first framed block (39) + partial second block header (4) + 10 bytes
    val full = encryptedFile.readBytes()
    val torn = full.copyOfRange(0, 85 + 39 + 4 + 10)
    encryptedFile.writeBytes(torn)

    val manager = StreamDecryptionManager(kek, encryptedFile)
    val pulled = mutableListOf<ByteArray>()
    while (true) {
      val chunk = manager.readNext() ?: break
      if (chunk.data.isNotEmpty()) {
        pulled.add(chunk.data)
      }
    }

    assertEquals("Only the intact blocks are recovered", 1, pulled.size)
    assertArrayEquals(chunks[0], pulled[0])
    assertEquals("A torn tail means the session was interrupted", RecoveryStatus.Interrupted, manager.recoveryStatus())
  }

  @Test
  fun testCrashAtBlockBoundaryReportsInterruptedAndKeepsAudio() {
    val chunks = listOf("Chunk 1".toByteArray(), "Chunk 2".toByteArray())
    val encryptedFile = File(tempDir, "boundary_crash.dat")
    writeV2File(encryptedFile, chunks)

    // Simulate a crash after the last data block was written, before close()
    // wrote the empty flagged terminator
    val full = encryptedFile.readBytes()
    val withoutTerminator = full.copyOfRange(0, full.size - (4 + 28))
    encryptedFile.writeBytes(withoutTerminator)

    val manager = StreamDecryptionManager(kek, encryptedFile)
    val pulled = mutableListOf<ByteArray>()
    while (true) {
      val chunk = manager.readNext() ?: break
      if (chunk.data.isNotEmpty()) {
        pulled.add(chunk.data)
      }
    }

    assertEquals("All written audio blocks are recovered", 2, pulled.size)
    assertArrayEquals(chunks[0], pulled[0])
    assertArrayEquals(chunks[1], pulled[1])
    assertEquals("A file without its terminator was interrupted, not corrupted", RecoveryStatus.Interrupted, manager.recoveryStatus())
  }

  @Test
  fun testReadNextReturnsBlocksInOrderUntilExhausted() {
    val chunks = listOf("Chunk 1", "Chunk 2", "Chunk 3")
    val encryptedFile = File(tempDir, "pull_multiple.dat")
    writeV2File(encryptedFile, chunks.map { it.toByteArray() })

    val manager = StreamDecryptionManager(kek, encryptedFile)
    val first = manager.readNext()
    val second = manager.readNext()
    val third = manager.readNext()
    val fourth = manager.readNext()
    val fifth = manager.readNext()

    assertEquals("Chunk 1", String(first!!.data))
    assertEquals("Chunk 2", String(second!!.data))
    assertEquals("Chunk 3", String(third!!.data))
    assertTrue("The empty terminator is the flagged chunk", fourth!!.isLast)
    assertEquals(0, fourth!!.data.size)
    assertEquals(null, fifth)
  }

  @Test
  fun testCloseReleasesTheStreamEarly() {
    val chunks = listOf("Chunk 1", "Chunk 2")
    val encryptedFile = File(tempDir, "pull_closed.dat")
    writeV2File(encryptedFile, chunks.map { it.toByteArray() })

    val manager = StreamDecryptionManager(kek, encryptedFile)
    val first = manager.readNext()
    manager.close()
    val afterClose = manager.readNext()

    assertTrue(first != null)
    assertEquals(null, afterClose)
  }

  /** Writes a v2 file through the real EncryptionStream with the given KEK, one block per chunk. */
  private fun writeV2File(target: File, chunks: List<ByteArray>) {
    val stream = EncryptionStream(kek, target)
    stream.initialize()
    for (chunk in chunks) {
      stream.write(chunk)
      stream.flush()
    }
    stream.close()
  }
}
