package expo.modules.securerecorder

import java.io.File
import java.io.FileOutputStream
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import expo.modules.securerecorder.exception.InitializationException
import expo.modules.securerecorder.synthetic.SyntheticMicrophoneFactory

/**
 * Unit tests for the synthetic microphone (runs in both unit-test variants).
 * The oracle is the production contract: the bytes a session pulls out of the synthetic source are the WAV's PCM bytes, a resume
 * continues from the shared playhead, a new session replays from the beginning,
 * and a full capture round-trips through EncryptionStream + StreamDecryptionManager
 * byte-identically.
 */
class SyntheticMicrophoneTest {

  private lateinit var kek: SecretKey
  private lateinit var wavFile: File
  private lateinit var datFile: File
  private val pcmBytes: ByteArray = ByteArray(4096) { index -> (index % 251).toByte() }

  @org.junit.Before
  fun setup() {
    val keyGenerator = KeyGenerator.getInstance("AES")
    keyGenerator.init(256)
    kek = keyGenerator.generateKey()
    wavFile = File.createTempFile("test_synthetic_", ".wav")
    datFile = File.createTempFile("test_synthetic_", ".dat")
    wavFile.deleteOnExit()
    datFile.deleteOnExit()
    writeWav(wavFile, pcmBytes)
  }

  @org.junit.After
  fun tearDown() {
    wavFile.delete()
    datFile.delete()
  }

  @Test
  fun `read returns the wav pcm bytes in order`() {
    val factory = SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 1000.0)
    val source = factory.create("session-1")
    source.startRecording()

    val buffer = ByteArray(1024)
    val collected = mutableListOf<Byte>()
    var totalRead = 0
    while (totalRead < pcmBytes.size) {
      val read = source.read(buffer, 0, buffer.size)
      assertTrue(read > 0)
      for (index in 0 until read) {
        collected.add(buffer[index])
      }
      totalRead += read
    }

    assertArrayEquals(pcmBytes, collected.toByteArray())
  }

  @Test
  fun `a resume continues from the shared playhead and a new session replays`() {
    val factory = SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 1000.0)

    val first = factory.create("session-1")
    first.startRecording()
    val head = ByteArray(10)
    assertEquals(10, first.read(head, 0, head.size))

    val resumed = factory.create("session-1")
    resumed.startRecording()
    val tail = ByteArray(20)
    assertEquals(20, resumed.read(tail, 0, tail.size))
    assertArrayEquals(pcmBytes.copyOfRange(10, 30), tail)

    val replayed = factory.create("session-2")
    replayed.startRecording()
    val replay = ByteArray(20)
    assertEquals(20, replayed.read(replay, 0, replay.size))
    assertArrayEquals(pcmBytes.copyOfRange(0, 20), replay)
  }

  @Test
  fun `an exhausted source returns zero without spinning past the stop`() {
    val factory = SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 1000.0)
    val source = factory.create("session-1")
    source.startRecording()
    source.read(ByteArray(pcmBytes.size), 0, pcmBytes.size)

    assertEquals(0, source.read(ByteArray(1024), 0, 1024))
    assertEquals(0, source.read(ByteArray(1024), 0, 1024))
  }

  @Test
  fun `a capture round-trips through encryption and decryption byte-identically`() {
    val factory = SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 1000.0)
    val source = factory.create("session-1")
    source.startRecording()

    val encryptionStream = EncryptionStream(kek, datFile)
    encryptionStream.initialize()
    val buffer = ByteArray(700)
    while (true) {
      val read = source.read(buffer, 0, buffer.size)
      if (read <= 0) {
        break
      }
      encryptionStream.write(buffer.copyOfRange(0, read))
    }
    encryptionStream.close()

    val decrypted = mutableListOf<Byte>()
    val reader = StreamDecryptionManager(kek, datFile)
    while (true) {
      val chunk = reader.readNext() ?: break
      for (byte in chunk.data) {
        decrypted.add(byte)
      }
      if (chunk.isLast) {
        break
      }
    }

    assertArrayEquals(pcmBytes, decrypted.toByteArray())
  }

  @Test
  fun `fromWav refuses a wav that is not pcm 16-bit mono 16 kHz`() {
    val wrongRate = File.createTempFile("test_synthetic_rate_", ".wav")
    wrongRate.deleteOnExit()
    writeWav(wrongRate, pcmBytes, sampleRate = 8000)

    assertThrows(InitializationException::class.java) {
      SyntheticMicrophoneFactory.fromWav(wrongRate.absolutePath, 1000.0)
    }
  }

  @Test
  fun `fromWav refuses a missing file and a sub-minimum playback speed`() {
    assertThrows(InitializationException::class.java) {
      SyntheticMicrophoneFactory.fromWav("/nonexistent/synthetic.wav", 1000.0)
    }
    assertThrows(InitializationException::class.java) {
      SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 0.01)
    }
  }

  /** Writes one canonical PCM WAV: 44-byte header, mono 16-bit at the given rate. */
  private fun writeWav(target: File, pcm: ByteArray, sampleRate: Int = 16000) {
    FileOutputStream(target).use { stream ->
      val byteRate = sampleRate * 2
      val header = ByteArray(44)
      putAscii(header, 0, "RIFF")
      putLittleEndianUInt32(header, 4, 36L + pcm.size)
      putAscii(header, 8, "WAVE")
      putAscii(header, 12, "fmt ")
      putLittleEndianUInt32(header, 16, 16L)
      putLittleEndianUInt16(header, 20, 1)
      putLittleEndianUInt16(header, 22, 1)
      putLittleEndianUInt32(header, 24, sampleRate.toLong())
      putLittleEndianUInt32(header, 28, byteRate.toLong())
      putLittleEndianUInt16(header, 32, 2)
      putLittleEndianUInt16(header, 34, 16)
      putAscii(header, 36, "data")
      putLittleEndianUInt32(header, 40, pcm.size.toLong())
      stream.write(header)
      stream.write(pcm)
    }
  }

  private fun putAscii(target: ByteArray, offset: Int, text: String) {
    text.toByteArray(Charsets.US_ASCII).forEachIndexed { index, byte -> target[offset + index] = byte }
  }

  private fun putLittleEndianUInt16(target: ByteArray, offset: Int, value: Int) {
    target[offset] = (value and 0xFF).toByte()
    target[offset + 1] = ((value shr 8) and 0xFF).toByte()
  }

  private fun putLittleEndianUInt32(target: ByteArray, offset: Int, value: Long) {
    target[offset] = (value and 0xFF).toByte()
    target[offset + 1] = ((value shr 8) and 0xFF).toByte()
    target[offset + 2] = ((value shr 16) and 0xFF).toByte()
    target[offset + 3] = ((value shr 24) and 0xFF).toByte()
  }
}
