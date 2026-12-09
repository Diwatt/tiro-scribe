package expo.modules.ondevicespeech.Platform.Value

import expo.modules.ondevicespeech.SpeechException
import expo.modules.ondevicespeech.Value.SpeechErrorCode

/** The PCM layout of a WAV fixture and where its samples start: only the
 * layout the injection path accepts (PCM 16-bit, 16 kHz, mono) is valid. */
internal data class WavPcmFormat(
  val channelCount: Int,
  val sampleRateHz: Int,
  val bitsPerSample: Int,
  val dataOffsetBytes: Int,
  val dataSizeBytes: Int,
) {
  companion object {
    internal const val PCM_FORMAT = 1
    internal const val BITS_PER_SAMPLE = 16
    internal const val CHANNEL_COUNT = 1
    internal const val SAMPLE_RATE_HZ = 16000

    /** @throws {SpeechException} UNSUPPORTED_FILE when the fixture is not
     * PCM 16 kHz mono 16-bit or its samples cannot be located. */
    internal fun readFrom(bytes: ByteArray): WavPcmFormat {
      if (bytes.size < HEADER_MIN_BYTES || readAscii(bytes, 0) != "RIFF" || readAscii(bytes, 8) != "WAVE") {
        throw SpeechException("The fixture is not a RIFF/WAVE file", SpeechErrorCode.UnsupportedFile)
      }
      var format: WavPcmFormat? = null
      var cursor = 12
      while (cursor + CHUNK_HEADER_BYTES <= bytes.size) {
        val chunkId = readAscii(bytes, cursor)
        val chunkSize = readLittleEndianInt(bytes, cursor + 4)
        val payloadOffset = cursor + CHUNK_HEADER_BYTES
        if (chunkId == "fmt ") {
          format = readFormat(bytes, payloadOffset)
        }
        if (chunkId == "data") {
          val pcm = format ?: throw SpeechException("The fixture has no fmt chunk", SpeechErrorCode.UnsupportedFile)
          val dataSize = minOf(chunkSize, bytes.size - payloadOffset)

          return pcm.copy(dataOffsetBytes = payloadOffset, dataSizeBytes = dataSize)
        }
        // chunks are word-aligned: an odd payload carries one pad byte
        cursor = payloadOffset + chunkSize + (chunkSize and 1)
      }

      throw SpeechException("The fixture has no data chunk", SpeechErrorCode.UnsupportedFile)
    }

    private fun readFormat(bytes: ByteArray, offset: Int): WavPcmFormat {
      val audioFormat = readLittleEndianShort(bytes, offset)
      val channelCount = readLittleEndianShort(bytes, offset + 2)
      val sampleRateHz = readLittleEndianInt(bytes, offset + 4)
      val bitsPerSample = readLittleEndianShort(bytes, offset + 14)
      if (
        audioFormat != PCM_FORMAT ||
        channelCount != CHANNEL_COUNT ||
        sampleRateHz != SAMPLE_RATE_HZ ||
        bitsPerSample != BITS_PER_SAMPLE
      ) {
        throw SpeechException(
          "The fixture must be PCM 16-bit 16 kHz mono (got format=$audioFormat channels=$channelCount rate=$sampleRateHz bits=$bitsPerSample)",
          SpeechErrorCode.UnsupportedFile,
        )
      }

      return WavPcmFormat(channelCount, sampleRateHz, bitsPerSample, 0, 0)
    }

    private fun readAscii(bytes: ByteArray, offset: Int): String =
      String(bytes, offset, 4, Charsets.US_ASCII)

    private fun readLittleEndianShort(bytes: ByteArray, offset: Int): Int =
      (bytes[offset].toInt() and 0xFF) or ((bytes[offset + 1].toInt() and 0xFF) shl 8)

    private fun readLittleEndianInt(bytes: ByteArray, offset: Int): Int =
      (bytes[offset].toInt() and 0xFF) or
        ((bytes[offset + 1].toInt() and 0xFF) shl 8) or
        ((bytes[offset + 2].toInt() and 0xFF) shl 16) or
        ((bytes[offset + 3].toInt() and 0xFF) shl 24)

    private const val CHUNK_HEADER_BYTES = 8
    private const val HEADER_MIN_BYTES = 44
  }
}
