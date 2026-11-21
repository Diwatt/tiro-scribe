package expo.modules.securerecorder.synthetic

import java.io.File
import java.io.RandomAccessFile
import expo.modules.securerecorder.exception.InitializationException

/**
 * Parses the RIFF chunk list of a WAV file (dev-only tool) and validates the
 * capture contract on the way: only fmt and data are interpreted, unknown
 * chunks are skipped whole (RIFF pads odd sizes to the next word).
 */
internal object WavHeaderParser {
  private const val RIFF_HEADER_LENGTH = 12
  private const val RIFF_MAGIC_OFFSET = 0
  private const val WAVE_MAGIC_OFFSET = 8
  private const val CHUNK_HEADER_LENGTH = 8
  private const val CHUNK_ID_LENGTH = 4
  private const val CHUNK_SIZE_OFFSET = 4
  private const val FORMAT_CHUNK_ID = "fmt "
  private const val DATA_CHUNK_ID = "data"
  private const val AUDIO_FORMAT_OFFSET = 0
  private const val CHANNELS_OFFSET = 2
  private const val SAMPLE_RATE_OFFSET = 4
  private const val BITS_PER_SAMPLE_OFFSET = 14

  internal fun parse(file: File): WavLayout {
    RandomAccessFile(file, "r").use { reader ->
      requireRiffHeader(reader, file)

      return findDataChunk(reader, file)
    }
  }

  /** Validates the leading RIFF/WAVE magic; the reader then sits on the first chunk header. */
  private fun requireRiffHeader(reader: RandomAccessFile, file: File) {
    val riffHeader = ByteArray(RIFF_HEADER_LENGTH)
    if (reader.read(riffHeader) != RIFF_HEADER_LENGTH ||
      !hasAscii(riffHeader, RIFF_MAGIC_OFFSET, "RIFF") ||
      !hasAscii(riffHeader, WAVE_MAGIC_OFFSET, "WAVE")
    ) {
      throw InitializationException("Synthetic microphone is not a RIFF/WAVE file: ${file.name}")
    }
  }

  /** Walks the chunk list until the data chunk: fmt is validated on the way,
   * unknown chunks are skipped whole. A zero-size data chunk is skipped like
   * any unknown one - a WAV that carries no bytes is no replay source. */
  private fun findDataChunk(reader: RandomAccessFile, file: File): WavLayout {
    var format: WavFormat? = null
    while (true) {
      val header = readChunkHeader(reader) ?: break
      when (header.id) {
        FORMAT_CHUNK_ID -> format = readFormat(reader, header.size)
        DATA_CHUNK_ID -> {
          requireCaptureFormat(format, file)
          if (header.size > 0L) {
            return WavLayout(dataOffset = reader.filePointer, dataLength = header.size)
          }
        }
        else -> skipChunk(reader, header.size)
      }
    }

    throw InitializationException("Synthetic microphone WAV carries no data chunk: ${file.name}")
  }

  /** Reads one chunk prologue, null when the file ends before a full one. */
  private fun readChunkHeader(reader: RandomAccessFile): ChunkHeader? {
    val header = ByteArray(CHUNK_HEADER_LENGTH)
    if (reader.read(header) != CHUNK_HEADER_LENGTH) {
      return null
    }

    return ChunkHeader(
      id = String(header, 0, CHUNK_ID_LENGTH, Charsets.US_ASCII),
      size = readLittleEndianUInt32(header, CHUNK_SIZE_OFFSET),
    )
  }

  /** Jumps over one chunk body, word padding included. */
  private fun skipChunk(reader: RandomAccessFile, size: Long) {
    val paddedSize = size + (size % 2)
    reader.seek(reader.filePointer + paddedSize)
  }

  private fun readFormat(reader: RandomAccessFile, chunkSize: Long): WavFormat {
    val bytes = ByteArray(chunkSize.toInt())
    if (reader.read(bytes) != chunkSize.toInt()) {
      throw InitializationException("Synthetic microphone WAV has a truncated fmt chunk")
    }

    return WavFormat(
      audioFormat = readLittleEndianUInt16(bytes, AUDIO_FORMAT_OFFSET),
      channels = readLittleEndianUInt16(bytes, CHANNELS_OFFSET),
      sampleRate = readLittleEndianUInt32(bytes, SAMPLE_RATE_OFFSET),
      bitsPerSample = readLittleEndianUInt16(bytes, BITS_PER_SAMPLE_OFFSET),
    )
  }

  private fun requireCaptureFormat(format: WavFormat?, file: File) {
    val wavFormat = format ?: throw InitializationException("Synthetic microphone WAV has no fmt chunk: ${file.name}")
    if (!wavFormat.matchesCaptureFormat()) {
      throw InitializationException(
        "Synthetic microphone must be PCM 16-bit mono 16 kHz, got ${wavFormat.describe()}: ${file.name}",
      )
    }
  }

  private fun hasAscii(bytes: ByteArray, offset: Int, text: String): Boolean {
    val expected = text.toByteArray(Charsets.US_ASCII)

    return expected.indices.all { bytes[offset + it] == expected[it] }
  }

  private fun readLittleEndianUInt16(bytes: ByteArray, offset: Int): Int {
    val lowByte = bytes[offset].toInt() and 0xFF
    val highByte = bytes[offset + 1].toInt() and 0xFF

    return lowByte or (highByte shl 8)
  }

  private fun readLittleEndianUInt32(bytes: ByteArray, offset: Int): Long {
    val lowHalf = readLittleEndianUInt16(bytes, offset).toLong() and 0xFFFF
    val highHalf = readLittleEndianUInt16(bytes, offset + 2).toLong() and 0xFFFF

    return lowHalf or (highHalf shl 16)
  }

  /** One 8-byte RIFF chunk prologue. */
  private data class ChunkHeader(
    val id: String,
    val size: Long,
  )
}
