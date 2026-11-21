package expo.modules.securerecorder.synthetic

import java.io.File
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

  internal fun create(sessionId: String): SyntheticMicrophone {
    if (sessionId != lastSessionId) {
      lastSessionId = sessionId
      playhead.rewind()
    }

    return SyntheticMicrophone(wavFile, playhead, playbackSpeed)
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
