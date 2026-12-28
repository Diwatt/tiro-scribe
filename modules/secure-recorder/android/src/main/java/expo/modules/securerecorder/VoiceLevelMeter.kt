package expo.modules.securerecorder

import kotlin.math.log10
import kotlin.math.max
import kotlin.math.sqrt

/**
 * VoiceLevelMeter - measures the loudness of the captured PCM16LE stream: it
 * accumulates samples into windows of about 33 ms and reports each window RMS
 * in dBFS, about [EMIT_HZ] times per second. Only the level number leaves the
 * class: no sample is exposed, stored or logged. Isomorphic with iOS.
 */
internal class VoiceLevelMeter(private val sampleRate: Int = DEFAULT_SAMPLE_RATE) {
  companion object {
    internal const val BYTES_PER_SAMPLE = 2
    internal const val DEFAULT_SAMPLE_RATE = 16000
    internal const val EMIT_HZ = 30
    internal const val DBFS_FLOOR = -100.0
    internal const val PCM16_FULL_SCALE = 32768.0

    /** Converts a normalized linear RMS amplitude (0..1) to dBFS, clamped to [DBFS_FLOOR]. */
    internal fun convertRmsToDbfs(rms: Double): Double {
      if (rms <= 0.0) {
        return DBFS_FLOOR
      }
      return max(DBFS_FLOOR, 20.0 * log10(rms))
    }
  }

  private val samplesPerWindow: Int = max(1, sampleRate / EMIT_HZ)
  private var windowSampleCount: Int = 0
  private var windowSumOfSquares: Double = 0.0

  /** Feeds [count] PCM16LE bytes and calls [onLevelDbfs] once per completed window. */
  internal fun measure(buffer: ByteArray, count: Int, onLevelDbfs: (Double) -> Unit) {
    val usableByteCount = count - (count % BYTES_PER_SAMPLE)
    var index = 0
    while (index < usableByteCount) {
      accumulateSample(readNormalizedSample(buffer, index))
      index += BYTES_PER_SAMPLE
      completeWindowIfReady(onLevelDbfs)
    }
  }

  /** Drops the partial window so the next measurement starts from zero. */
  internal fun reset() {
    resetWindow()
  }

  private fun readNormalizedSample(buffer: ByteArray, byteIndex: Int): Double {
    val low = buffer[byteIndex].toInt() and 0xFF
    val high = (buffer[byteIndex + 1].toInt() and 0xFF) shl 8

    return (low or high).toShort().toDouble() / PCM16_FULL_SCALE
  }

  private fun accumulateSample(sample: Double) {
    windowSumOfSquares += sample * sample
    windowSampleCount += 1
  }

  private fun completeWindowIfReady(onLevelDbfs: (Double) -> Unit) {
    if (windowSampleCount < samplesPerWindow) {
      return
    }
    val rms = sqrt(windowSumOfSquares / windowSampleCount)
    onLevelDbfs(convertRmsToDbfs(rms))
    resetWindow()
  }

  private fun resetWindow() {
    windowSampleCount = 0
    windowSumOfSquares = 0.0
  }
}
