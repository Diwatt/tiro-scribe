#if DEBUG
import Foundation

/**
 * Hands out the synthetic sources of one replay (debug builds only): fromWav
 * validates the file and the playback speed once; create is called by the
 * module's sample source override at every start of the audio capture - a new
 * session rewinds the playhead in plain sight, a resume continues from it
 * (isomorphic with Android SyntheticMicrophoneFactory).
 */
internal final class SyntheticMicrophoneFactory {
  private let wavFile: WavFile
  private let playhead: SyntheticPlayhead
  private let playbackSpeed: Double
  private var lastSessionId: String?

  private init(wavFile: WavFile, playhead: SyntheticPlayhead, playbackSpeed: Double) {
    self.wavFile = wavFile
    self.playhead = playhead
    self.playbackSpeed = playbackSpeed
  }

  internal func create(sessionId: String) -> SyntheticMicrophone {
    if sessionId != lastSessionId {
      lastSessionId = sessionId
      playhead.rewind()
    }

    return SyntheticMicrophone(wavFile: wavFile, playhead: playhead, playbackSpeed: playbackSpeed)
  }

  /** Releases the open WAV handle the replay reads from. */
  internal func close() {
    wavFile.close()
  }

  internal static func fromWav(wavPath: String, playbackSpeed: Double) throws -> SyntheticMicrophoneFactory {
    guard FileManager.default.fileExists(atPath: wavPath) else {
      throw SecureRecorderError.initializationFailed("Synthetic microphone file not found: \(wavPath)")
    }
    guard playbackSpeed >= SyntheticCapturePacer.minPlaybackSpeed else {
      throw SecureRecorderError.initializationFailed(
        "Synthetic microphone playback speed must be >= \(SyntheticCapturePacer.minPlaybackSpeed), got \(playbackSpeed)"
      )
    }

    return SyntheticMicrophoneFactory(
      wavFile: try WavFile.open(fileURL: URL(fileURLWithPath: wavPath)),
      playhead: SyntheticPlayhead(),
      playbackSpeed: playbackSpeed
    )
  }
}
#endif
