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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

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
  fun `an exhausted replay releases the exhaustion waiter`() {
    val factory = SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 1000.0)
    val source = factory.create("session-1")
    source.startRecording()
    source.read(ByteArray(pcmBytes.size / 2), 0, pcmBytes.size / 2)

    runBlocking {
      val waiter = launch { factory.waitForExhaustion() }
      delay(50)
      assertEquals(pcmBytes.size / 2, source.read(ByteArray(pcmBytes.size / 2), 0, pcmBytes.size / 2))
      // the read past the end marks the exhaustion the waiter holds on
      assertEquals(0, source.read(ByteArray(1024), 0, 1024))
      waiter.join()
    }

    // a wait on an already exhausted replay returns at once
    runBlocking {
      factory.waitForExhaustion()
    }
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
  fun `an orchestration cut short by a deadline writes exactly what it read across a LIST chunk and a silent head`() {
    val pcm = buildPcmWithSilentHead(silenceBytes = 4096, voicedBytes = 123904)
    writeWavWithInfoChunk(wavFile, pcm)
    val factory = SyntheticMicrophoneFactory.fromWav(wavFile.absolutePath, 100.0)
    val source = factory.create("session-1")
    source.startRecording()

    val deadline = System.currentTimeMillis() + 30
    val encryptionStream = EncryptionStream(kek, datFile)
    encryptionStream.initialize()
    val buffer = ByteArray(1024)
    val collected = mutableListOf<Byte>()
    while (System.currentTimeMillis() < deadline) {
      val read = source.read(buffer, 0, buffer.size)
      if (read > 0) {
        for (index in 0 until read) {
          collected.add(buffer[index])
        }
        encryptionStream.write(buffer.copyOfRange(0, read))
      }
    }
    source.stopRecording()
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

    assertTrue(
      "the truncated capture must cross the silent head into the voice, got ${collected.size} bytes",
      collected.size > 4096,
    )
    assertTrue("the deadline must cut before the file ends, got ${collected.size} bytes", collected.size < pcm.size)
    assertArrayEquals("the decrypted dat must be the exact data-chunk prefix it read", pcm.copyOf(collected.size), collected.toByteArray())
    assertArrayEquals("the dat must hold exactly the bytes the session read", collected.toByteArray(), decrypted.toByteArray())
  }

  /** Silent digital head first (what a real recording opens with), then non-zero voice-like bytes. */
  private fun buildPcmWithSilentHead(silenceBytes: Int, voicedBytes: Int): ByteArray {
    val pcm = ByteArray(silenceBytes + voicedBytes)
    for (index in 0 until voicedBytes) {
      pcm[silenceBytes + index] = ((index % 253) + 1).toByte()
    }
    return pcm
  }

  /** The ffmpeg-shaped WAV under test: a LIST/INFO chunk sits between fmt and
   * data, byte-for-byte like lavf63 writes it - the ISFT payload is
   * NUL-terminated and padded to even INSIDE the declared LIST size, so data
   * follows with no extra word pad. */
  private fun writeWavWithInfoChunk(target: File, pcm: ByteArray) {
    val infoPayload = mutableListOf<Byte>()
    putAscii(infoPayload, "INFO")
    putAscii(infoPayload, "ISFT")
    putLittleEndianUInt32(infoPayload, 13L)
    putAscii(infoPayload, "Lavf63.1.102")
    infoPayload.add(0)
    infoPayload.add(0)

    val bytes = mutableListOf<Byte>()
    putAscii(bytes, "RIFF")
    putLittleEndianUInt32(bytes, 44L + infoPayload.size + pcm.size)
    putAscii(bytes, "WAVE")
    putAscii(bytes, "fmt ")
    putLittleEndianUInt32(bytes, 16L)
    putLittleEndianUInt16(bytes, 1)
    putLittleEndianUInt16(bytes, 1)
    putLittleEndianUInt32(bytes, 16000L)
    putLittleEndianUInt32(bytes, 32000L)
    putLittleEndianUInt16(bytes, 2)
    putLittleEndianUInt16(bytes, 16)
    putAscii(bytes, "LIST")
    putLittleEndianUInt32(bytes, infoPayload.size.toLong())
    bytes.addAll(infoPayload)
    putAscii(bytes, "data")
    putLittleEndianUInt32(bytes, pcm.size.toLong())
    bytes.addAll(pcm.toList())
    target.writeBytes(bytes.toByteArray())
  }

  private fun putAscii(target: MutableList<Byte>, text: String) {
    text.toByteArray(Charsets.US_ASCII).forEach { byte -> target.add(byte) }
  }

  private fun putLittleEndianUInt16(target: MutableList<Byte>, value: Int) {
    target.add((value and 0xFF).toByte())
    target.add(((value shr 8) and 0xFF).toByte())
  }

  private fun putLittleEndianUInt32(target: MutableList<Byte>, value: Long) {
    target.add((value and 0xFF).toByte())
    target.add(((value shr 8) and 0xFF).toByte())
    target.add(((value shr 16) and 0xFF).toByte())
    target.add(((value shr 24) and 0xFF).toByte())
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
