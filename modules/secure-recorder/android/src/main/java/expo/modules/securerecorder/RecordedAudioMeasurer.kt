package expo.modules.securerecorder

import java.io.RandomAccessFile
import java.nio.ByteBuffer

/**
 * Measures the audio duration a sealed audio file actually carries, without
 * decrypting: it walks the framed blocks past the v2 header and sums their
 * plaintext sizes (frame size - nonce - tag). A frame the file cannot hold
 * whole (a crash cut the write short) or an aberrant frame size ends the walk
 * cleanly, so a crashed recording reports the audio that reached the disk.
 */
internal object RecordedAudioMeasurer {

  /** The audio duration in milliseconds the complete, well-sized frames carry. */
  internal fun measureDurationMs(reader: RandomAccessFile, bytesPerSecond: Int): Long {
    return measurePlaintextByteCount(reader) * 1000 / bytesPerSecond
  }

  /** The plaintext byte count the complete, well-sized frames carry. */
  private fun measurePlaintextByteCount(reader: RandomAccessFile): Long {
    reader.seek(SealedAudioBlock.HEADER_TOTAL_LENGTH.toLong())
    var plaintextByteCount = 0L
    val sizeBuffer = ByteArray(SealedAudioBlock.SIZE_HEADER_LENGTH)
    while (true) {
      if (reader.read(sizeBuffer) != SealedAudioBlock.SIZE_HEADER_LENGTH) {
        return plaintextByteCount // the file ends inside a frame size header
      }

      val frameSize = ByteBuffer.wrap(sizeBuffer).int
      if (frameSize < SealedAudioBlock.MINIMUM_SIZE || frameSize > SealedAudioBlock.MAX_FRAME_SIZE) {
        return plaintextByteCount // aberrant size: the tail is corrupt, stop cleanly
      }
      if (reader.filePointer + frameSize > reader.length()) {
        return plaintextByteCount // an incomplete frame: the crash cut it short
      }

      reader.seek(reader.filePointer + frameSize)
      plaintextByteCount += frameSize - SealedAudioBlock.NONCE_LENGTH - SealedAudioBlock.TAG_LENGTH
    }
  }
}
