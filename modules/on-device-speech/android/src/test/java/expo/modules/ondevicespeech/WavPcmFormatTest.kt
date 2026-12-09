package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Platform.Value.WavPcmFormat
import expo.modules.ondevicespeech.Value.SpeechErrorCode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

internal class WavPcmFormatTest {
  @Test
  fun `reads the layout and the data offset of a PCM 16 kHz mono fixture`() {
    val format = WavPcmFormat.readFrom(wavOf())

    assertEquals(1, format.channelCount)
    assertEquals(16000, format.sampleRateHz)
    assertEquals(16, format.bitsPerSample)
    assertEquals(44, format.dataOffsetBytes)
    assertEquals(4, format.dataSizeBytes)
  }

  @Test
  fun `skips an extra chunk before the data chunk`() {
    val format = WavPcmFormat.readFrom(wavOf(extraChunkBytes = 10))

    assertEquals(62, format.dataOffsetBytes)
    assertEquals(4, format.dataSizeBytes)
  }

  @Test
  fun `rejects a stereo fixture`() {
    val error = assertThrows(SpeechException::class.java) { WavPcmFormat.readFrom(wavOf(channels = 2)) }

    assertEquals(SpeechErrorCode.UnsupportedFile, error.code)
  }

  @Test
  fun `rejects a fixture that is not RIFF`() {
    val bytes = wavOf().also { it[0] = 'X'.code.toByte() }

    val error = assertThrows(SpeechException::class.java) { WavPcmFormat.readFrom(bytes) }

    assertEquals(SpeechErrorCode.UnsupportedFile, error.code)
  }

  @Test
  fun `rejects a fixture without a data chunk`() {
    val headerWithoutData = wavOf().copyOfRange(0, 36)
    val bytes = headerWithoutData + ByteArray(8)

    val error = assertThrows(SpeechException::class.java) { WavPcmFormat.readFrom(bytes) }

    assertEquals(SpeechErrorCode.UnsupportedFile, error.code)
  }

  @Test
  fun `rejects a fixture without a fmt chunk`() {
    val bytes = wavOf().copyOfRange(0, 12) + wavOf().copyOfRange(36, 48)

    val error = assertThrows(SpeechException::class.java) { WavPcmFormat.readFrom(bytes) }

    assertEquals(SpeechErrorCode.UnsupportedFile, error.code)
  }

  @Test
  fun `rejects a fixture shorter than a WAV header`() {
    val error = assertThrows(SpeechException::class.java) { WavPcmFormat.readFrom(ByteArray(10)) }

    assertEquals(SpeechErrorCode.UnsupportedFile, error.code)
  }

  private fun wavOf(
    audioFormat: Int = 1,
    channels: Int = 1,
    sampleRate: Int = 16000,
    bitsPerSample: Int = 16,
    extraChunkBytes: Int = 0,
  ): ByteArray {
    val dataSize = 4
    val bytes = mutableListOf<Byte>()

    fun ascii(value: String) {
      value.forEach { character -> bytes.add(character.code.toByte()) }
    }

    fun u16(value: Int) {
      bytes.add((value and 0xFF).toByte())
      bytes.add(((value shr 8) and 0xFF).toByte())
    }

    fun u32(value: Int) {
      bytes.add((value and 0xFF).toByte())
      bytes.add(((value shr 8) and 0xFF).toByte())
      bytes.add(((value shr 16) and 0xFF).toByte())
      bytes.add(((value shr 24) and 0xFF).toByte())
    }

    val fmtSize = 16
    val extraSize = if (extraChunkBytes > 0) 8 + extraChunkBytes else 0
    ascii("RIFF")
    u32(4 + 8 + fmtSize + extraSize + 8 + dataSize)
    ascii("WAVE")
    ascii("fmt ")
    u32(fmtSize)
    u16(audioFormat)
    u16(channels)
    u32(sampleRate)
    u32(sampleRate * channels * bitsPerSample / 8)
    u16(channels * bitsPerSample / 8)
    u16(bitsPerSample)
    if (extraChunkBytes > 0) {
      ascii("LIST")
      u32(extraChunkBytes)
      repeat(extraChunkBytes) { bytes.add(0) }
    }
    ascii("data")
    u32(dataSize)
    repeat(dataSize) { bytes.add(0) }

    return bytes.toByteArray()
  }
}
