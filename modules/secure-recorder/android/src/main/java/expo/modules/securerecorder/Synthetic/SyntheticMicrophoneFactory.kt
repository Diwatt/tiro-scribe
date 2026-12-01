package expo.modules.securerecorder.synthetic

import java.io.File
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock
import kotlin.coroutines.Continuation
import kotlin.coroutines.resume
import kotlin.coroutines.suspendCoroutine
import expo.modules.securerecorder.exception.InitializationException

/**
 * Hands out the synthetic sources of one replay (dev-only tool): fromWav
 * validates the file and the playback speed once; create() is called by the
 * module's sample source override at every startAudioCapture - a new session
 * rewinds the playhead in plain sight, a resume continues from it.
 */
internal class SyntheticMicrophoneFactory private constructor(
  private val wavFile: WavFile,
  private val playhead: SyntheticPlayhead,
  private val playbackSpeed: Double,
) {
  private var lastSessionId: String? = null
  /** The NSLock of the Swift mirror: guards the flag-then-register race
   * between the capture thread (markExhausted) and the waiter. */
  private val exhaustionLock = ReentrantLock()
  private var isExhausted = false
  private var exhaustionContinuation: Continuation<Unit>? = null

  internal fun create(sessionId: String): SyntheticMicrophone {
    if (sessionId != lastSessionId) {
      lastSessionId = sessionId
      playhead.rewind()
    }

    return SyntheticMicrophone(wavFile, playhead, playbackSpeed) { markExhausted() }
  }

  /** Suspends until the replay exhausts its file; returns at once when it
   * already has (the wait bridges the read loop to the DEV-only module
   * function the bench stops the capture on). */
  internal suspend fun waitForExhaustion() {
    suspendCoroutine { continuation ->
      exhaustionLock.withLock {
        if (isExhausted) {
          continuation.resume(Unit)
        } else {
          exhaustionContinuation = continuation
        }
      }
    }
  }

  /** Resumes the waiter the first time the replay runs out; later exhausted
   * reads are no-ops. */
  private fun markExhausted() {
    exhaustionLock.withLock {
      if (isExhausted) {
        return
      }
      isExhausted = true
      exhaustionContinuation?.resume(Unit)
      exhaustionContinuation = null
    }
  }

  /** Releases the open WAV handle the replay reads from. */
  internal fun close() {
    wavFile.close()
  }

  internal companion object {
    internal fun fromWav(wavPath: String, playbackSpeed: Double): SyntheticMicrophoneFactory {
      val file = File(wavPath)
      if (!file.exists()) {
        throw InitializationException("Synthetic microphone file not found: $wavPath")
      }
      if (playbackSpeed < SyntheticCapturePacer.MIN_PLAYBACK_SPEED) {
        throw InitializationException(
          "Synthetic microphone playback speed must be >= ${SyntheticCapturePacer.MIN_PLAYBACK_SPEED}, got $playbackSpeed",
        )
      }

      return SyntheticMicrophoneFactory(WavFile.open(file), SyntheticPlayhead(), playbackSpeed)
    }
  }
}
