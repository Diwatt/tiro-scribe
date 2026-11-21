package expo.modules.securerecorder.synthetic

import kotlin.math.max

/**
 * The real-time cadence of one synthetic replay (dev-only tool): the
 * wall-clock timeline of the capture divided by playbackSpeed (1.0 = real
 * time, 10.0 = ten times faster). waitUntilDue sleeps until the read at the
 * given position falls due, exactly like a blocking AudioRecord read;
 * waitOneBufferDuration parks an exhausted replay one buffer's worth of
 * timeline between reads instead of spinning.
 */
internal class SyntheticCapturePacer(private val playbackSpeed: Double) {
  private var anchorNanos = 0L
  private var baselinePosition = 0L

  /** Anchors the wall clock at the position the replay (re)starts from. */
  internal fun restartFrom(position: Long) {
    anchorNanos = System.nanoTime()
    baselinePosition = position
  }

  internal fun waitUntilDue(position: Long) {
    if (anchorNanos == 0L) {
      restartFrom(position)

      return
    }

    val elapsedIntoReplay = max(position - baselinePosition, 0L)
    val deadlineNanos = anchorNanos + (elapsedIntoReplay * 1_000_000_000L / effectiveBytesPerSecond()).toLong()
    val sleepNanos = deadlineNanos - System.nanoTime()
    if (sleepNanos > 0L) {
      Thread.sleep(sleepNanos / 1_000_000L, (sleepNanos % 1_000_000L).toInt())
    }
  }

  internal fun waitOneBufferDuration(bufferLength: Int) {
    if (anchorNanos == 0L) {
      return
    }
    val idleSeconds = bufferLength / effectiveBytesPerSecond()
    Thread.sleep(max(idleSeconds * 1_000L, 1.0).toLong())
  }

  private fun effectiveBytesPerSecond(): Double {
    return BYTES_PER_SECOND * max(playbackSpeed, MIN_PLAYBACK_SPEED)
  }

  internal companion object {
    private const val BYTES_PER_SECOND = 32000.0
    internal const val MIN_PLAYBACK_SPEED = 0.1
  }
}
