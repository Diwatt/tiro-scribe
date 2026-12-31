package expo.modules.securerecorder

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.File
import javax.crypto.AEADBadTagException
import javax.crypto.spec.SecretKeySpec

/**
 * Cross-platform reference tests for the TSV2 wire format: the same fixture
 * files, test KEK and expected plaintext are read identically by Android and
 * iOS. The fixtures live in modules/secure-recorder/fixtures.
 *
 * ISOMORPHIC: These tests mirror the iOS Tsv2FixtureTests.
 */
class Tsv2FixtureTest {

  companion object {
    private const val KEK_HEX = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
    private const val UUID_HEX = "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf"
    private const val PLAINTEXT_0 = "tsv2 fixture block 0"
    private const val PLAINTEXT_1 = "tsv2 fixture block 1"
    private const val EXPECTED_HEADER_AAD_HEX = "5453563202a0a1a2a3a4a5a6a7a8a9aaabacadaeaf"
    private const val EXPECTED_BLOCK_AAD_HEX = "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf0000000201"

    private val KEK = SecretKeySpec(fromHex(KEK_HEX), "AES")
    private val UUID_BYTES = fromHex(UUID_HEX)

    private fun fromHex(text: String): ByteArray =
      ByteArray(text.length / 2) { index ->
        text.substring(index * 2, index * 2 + 2).toInt(16).toByte()
      }

    private fun toHex(bytes: ByteArray): String =
      bytes.joinToString("") { "%02x".format(it) }
  }

  // MARK: - Test: The Valid Reference File Decrypts Identically

  @Test
  fun testValidReferenceFileDecryptsIdentically() {
    val manager = StreamDecryptionManager(KEK, fixtureFile("valid.dat"))
    val chunks = pullAll(manager)

    assertEquals("Two data blocks plus the empty flagged terminator", 3, chunks.size)
    assertArrayEquals(PLAINTEXT_0.toByteArray(), chunks[0].data)
    assertArrayEquals(PLAINTEXT_1.toByteArray(), chunks[1].data)
    assertEquals(0, chunks[2].data.size)
    assertFalse(chunks[0].isLast)
    assertFalse(chunks[1].isLast)
    assertTrue("The empty terminator is the flagged chunk", chunks[2].isLast)
    assertEquals(RecoveryStatus.Clean, manager.recoveryStatus())
    assertEquals(null, manager.readNext())
  }

  // MARK: - Test: Reordered Reference Blocks Fail Authentication

  @Test
  fun testReorderedReferenceBlocksFailAuthentication() {
    val manager = StreamDecryptionManager(KEK, fixtureFile("reordered.dat"))

    try {
      manager.readNext()
      fail("Expected an authentication failure")
    } catch (e: AEADBadTagException) {
      // the block index in the AAD no longer matches: reordering is detected
    }
  }

  // MARK: - Test: Truncated Reference File Reports Interrupted And Keeps Intact Blocks

  @Test
  fun testTruncatedReferenceFileReportsInterruptedAndKeepsIntactBlocks() {
    val manager = StreamDecryptionManager(KEK, fixtureFile("truncated.dat"))
    val chunks = pullAll(manager)

    assertEquals("Only the intact first block is recovered", 1, chunks.size)
    assertArrayEquals(PLAINTEXT_0.toByteArray(), chunks[0].data)
    assertFalse(chunks[0].isLast)
    assertEquals(RecoveryStatus.Interrupted, manager.recoveryStatus())
  }

  // MARK: - Test: Tampered Reference File Fails Authentication

  @Test
  fun testTamperedReferenceFileFailsAuthentication() {
    val manager = StreamDecryptionManager(KEK, fixtureFile("tampered.dat"))

    try {
      pullAll(manager)
      fail("Expected an authentication failure")
    } catch (e: AEADBadTagException) {
      // the modified ciphertext byte fails the GCM tag
    }
  }

  // MARK: - Test: Missing Last Block Reference File Reports Interrupted

  @Test
  fun testMissingLastBlockReferenceFileReportsInterrupted() {
    val manager = StreamDecryptionManager(KEK, fixtureFile("missing-last-block.dat"))
    val chunks = pullAll(manager)

    assertEquals("Both written audio blocks are recovered", 2, chunks.size)
    assertArrayEquals(PLAINTEXT_0.toByteArray(), chunks[0].data)
    assertArrayEquals(PLAINTEXT_1.toByteArray(), chunks[1].data)
    assertFalse(chunks[0].isLast)
    assertFalse("Without the flagged terminator, the last block stays unflagged", chunks[1].isLast)
    assertEquals(RecoveryStatus.Interrupted, manager.recoveryStatus())
  }

  // MARK: - Test: The Reference AAD Layout Is Stable

  @Test
  fun testReferenceAadLayoutIsStable() {
    assertEquals(EXPECTED_HEADER_AAD_HEX, toHex(SealedAudioBlock.headerAad(UUID_BYTES)))
    assertEquals(EXPECTED_BLOCK_AAD_HEX, toHex(SealedAudioBlock.blockAad(UUID_BYTES, 2, true)))
  }

  // MARK: - Helpers

  /** The shared fixture directory, resolved from the test working directory upwards. */
  private fun fixtureFile(name: String): File {
    var candidate: File? = File(System.getProperty("user.dir")).absoluteFile
    while (candidate != null) {
      val shared = File(candidate, "modules/secure-recorder/fixtures/$name")
      if (shared.isFile) {
        return shared
      }
      val local = File(candidate, "fixtures/$name")
      if (File(candidate, "android").isDirectory && File(candidate, "ios").isDirectory && local.isFile) {
        return local
      }
      candidate = candidate.parentFile
    }
    throw IllegalStateException("TSV2 fixture not found: $name")
  }

  private fun pullAll(manager: StreamDecryptionManager): List<DecryptedChunk> {
    val chunks = mutableListOf<DecryptedChunk>()
    while (true) {
      val chunk = manager.readNext() ?: break
      chunks.add(chunk)
    }

    return chunks
  }
}
