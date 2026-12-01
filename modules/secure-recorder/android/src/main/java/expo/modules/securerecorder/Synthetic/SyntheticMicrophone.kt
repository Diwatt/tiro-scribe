package expo.modules.securerecorder.synthetic

import expo.modules.securerecorder.CaptureSource
import java.io.IOException
import kotlin.math.min

/**
 * The synthetic microphone (dev-only tool): replays a 16 kHz mono 16-bit PCM
 * WAV through the CaptureSource contract, so the Session and the Pipeline
 * consume identical buffers whether the microphone or this source feeds them.
 * One step per read: wait for the position to fall due, read the bytes, move
 * the playhead forward. An exhausted replay keeps ticking at the same cadence
 * and returns 0, so the recording ends the way a user stops a real one; the
 * first exhausted read announces the replay's end through onExhausted.
 */
internal class SyntheticMicrophone internal constructor(
  private val wavFile: WavFile,
  private val playhead: SyntheticPlayhead,
  playbackSpeed: Double,
  private val onExhausted: (() -> Unit)? = null,
) : CaptureSource {
  private val pacer = SyntheticCapturePacer(playbackSpeed)
  private var started = false

  override fun startRecording() {
    pacer.restartFrom(playhead.position)
    started = true
  }

  override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
    if (!started) {
      return 0
    }
    pacer.waitUntilDue(playhead.position)

    val chunkBytes = min(length, wavFile.countRemainingBytesFrom(playhead.position))
    if (chunkBytes <= 0) {
      onExhausted?.invoke()
      pacer.waitOneBufferDuration(length)

      return 0
    }

    return try {
      val read = wavFile.readAt(playhead.position, buffer, offset, chunkBytes)
      playhead.moveForward(read)
      read
    } catch (_: IOException) {
      // Isomorphic with iOS: an IO failure surfaces as the read-error signal (-1)
      -1
    }
  }

  override fun stopRecording() {
    started = false
  }
}
