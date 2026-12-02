package expo.modules.securerecorder

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Unit tests for RecordedAudioMeasurer: a crashed recording (no final block,
 * a frame cut short) reports the audio that reached the disk, a file with
 * nothing past the header reports zero and an aberrant frame size ends the
 * walk cleanly.
 */
class RecordedAudioMeasurerTest {

  private lateinit var kek: SecretKey
  private lateinit var outputFile: File

  @Before
  fun setup() {
    val keyGenerator = KeyGenerator.getInstance("AES")
    keyGenerator.init(256)
    kek = keyGenerator.generateKey()
    outputFile = File(System.getProperty("java.io.tmpdir"), "test_measurer_${System.currentTimeMillis()}.dat")
  }

  @After
  fun tearDown() {
    outputFile.delete()
  }

  @Test
  fun `a file without the final block reports the plaintext it carries`() {
    writeRecording(plaintextChunkSizes = listOf(SealedAudioBlock.MAX_PLAINTEXT_LENGTH, 2816), terminate = false)

    RandomAccessFile(outputFile, "r").use { reader ->
      assertEquals(600L, RecordedAudioMeasurer.measureDurationMs(reader, bytesPerSecond = 32000))
    }
  }

  @Test
  fun `a frame the file cannot hold whole is ignored and the walk stops cleanly`() {
    writeRecording(plaintextChunkSizes = listOf(SealedAudioBlock.MAX_PLAINTEXT_LENGTH, 2816), terminate = false)
    appendFrame(declaredSize = 100, payloadBytes = 10)

    RandomAccessFile(outputFile, "r").use { reader ->
      assertEquals(600L, RecordedAudioMeasurer.measureDurationMs(reader, bytesPerSecond = 32000))
    }
  }

  @Test
  fun `a file with nothing past the header reports zero`() {
    writeRecording(plaintextChunkSizes = emptyList(), terminate = false)

    RandomAccessFile(outputFile, "r").use { reader ->
      assertEquals(0L, RecordedAudioMeasurer.measureDurationMs(reader, bytesPerSecond = 32000))
    }
  }

  @Test
  fun `an aberrant frame size ends the walk before it counts the tail`() {
    writeRecording(plaintextChunkSizes = listOf(SealedAudioBlock.MAX_PLAINTEXT_LENGTH, 2816), terminate = false)
    appendFrame(declaredSize = SealedAudioBlock.MAX_FRAME_SIZE + 1, payloadBytes = SealedAudioBlock.MAX_FRAME_SIZE + 1)

    RandomAccessFile(outputFile, "r").use { reader ->
      assertEquals(600L, RecordedAudioMeasurer.measureDurationMs(reader, bytesPerSecond = 32000))
    }
  }

  /** Writes a recording of whole plaintext chunks; terminate=false leaves the
   * file without the final empty block, exactly like a crashed session. */
  private fun writeRecording(plaintextChunkSizes: List<Int>, terminate: Boolean) {
    val encryptionStream = EncryptionStream(kek, outputFile)
    encryptionStream.initialize()
    plaintextChunkSizes.forEach { chunkSize -> encryptionStream.write(ByteArray(chunkSize) { index -> (index % 251).toByte() }) }
    if (terminate) {
      encryptionStream.close()
    } else {
      encryptionStream.flush()
    }
  }

  /** Appends one raw frame header declaring the given size, followed by fewer bytes than declared when the payload is short. */
  private fun appendFrame(declaredSize: Int, payloadBytes: Int) {
    RandomAccessFile(outputFile, "rw").use { writer ->
      writer.seek(writer.length())
      writer.write(ByteBuffer.allocate(SealedAudioBlock.SIZE_HEADER_LENGTH).putInt(declaredSize).array())
      writer.write(ByteArray(payloadBytes))
    }
  }
}
