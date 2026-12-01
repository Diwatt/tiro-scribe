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
  private let exhaustionLock = NSLock()
  private var isExhausted = false
  private var exhaustionContinuation: CheckedContinuation<Void, Never>?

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

    return SyntheticMicrophone(wavFile: wavFile, playhead: playhead, playbackSpeed: playbackSpeed) { [weak self] in
      self?.markExhausted()
    }
  }

  /** Suspends until the replay exhausts its file; returns at once when it
   * already has (the wait bridges the read loop to the DEV-only module
   * function the bench stops the capture on). */
  internal func waitForExhaustion() async {
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      exhaustionLock.lock()
      defer { exhaustionLock.unlock() }
      if isExhausted {
        continuation.resume()
      } else {
        exhaustionContinuation = continuation
      }
    }
  }

  /** Resumes the waiter the first time the replay runs out; later exhausted
   * reads are no-ops. */
  private func markExhausted() {
    exhaustionLock.lock()
    defer { exhaustionLock.unlock() }
    guard !isExhausted else {
      return
    }
    isExhausted = true
    exhaustionContinuation?.resume()
    exhaustionContinuation = nil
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
