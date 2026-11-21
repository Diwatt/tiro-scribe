package expo.modules.securerecorder.synthetic

import java.io.File
import java.io.IOException
import java.io.RandomAccessFile

/**
 * PCM byte view of one open WAV file (dev-only tool): opens the file once,
 * validates the recording contract through WavHeaderParser (PCM 16-bit, mono,
 * 16 kHz - the exact capture format of AudioConfig) and serves reads from the
 * data chunk at any position. No re-encoding happens anywhere: the bytes the
 * microphone would have captured are the bytes this file carries.
 */
internal class WavFile private constructor(
  private val randomAccessFile: RandomAccessFile,
  private val layout: WavLayout,
) {
  internal val pcmByteLength: Long
    get() = layout.dataLength

  internal fun countRemainingBytesFrom(position: Long): Int {
    val remaining = layout.dataLength - position
    if (remaining <= 0L) {
      return 0
    }

    return minOf(remaining, Int.MAX_VALUE.toLong()).toInt()
  }

  internal fun readAt(position: Long, buffer: ByteArray, offset: Int, length: Int): Int {
    randomAccessFile.seek(layout.dataOffset + position)

    return randomAccessFile.read(buffer, offset, length)
  }

  /** Best-effort close: a debug replay source is not worth failing over. */
  internal fun close() {
    try {
      randomAccessFile.close()
    } catch (_: IOException) {
    }
  }

  internal companion object {
    internal fun open(file: File): WavFile {
      val layout = WavHeaderParser.parse(file)
      val randomAccessFile = RandomAccessFile(file, "r")

      return WavFile(randomAccessFile, layout)
    }
  }
}
