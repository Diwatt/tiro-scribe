#if DEBUG
import Foundation

/**
 * The synthetic microphone (debug builds only): replays a 16 kHz mono 16-bit
 * WAV through the CaptureSource contract, so the Session and the Pipeline
 * Pipeline consume identical buffers whether the microphone or this source
 * feeds them. One step per read: wait for the position to fall due, read the
 * bytes, move the playhead forward. An exhausted replay keeps ticking at the
 * same cadence and returns 0, so the recording ends the way a user stops a
 * real one (isomorphic with Android SyntheticMicrophone).
 */
internal final class SyntheticMicrophone: CaptureSource {
  private let wavFile: WavFile
  private let playhead: SyntheticPlayhead
  private let pacer: SyntheticCapturePacer
  private var started = false

  internal init(wavFile: WavFile, playhead: SyntheticPlayhead, playbackSpeed: Double) {
    self.wavFile = wavFile
    self.playhead = playhead
    self.pacer = SyntheticCapturePacer(playbackSpeed: playbackSpeed)
  }

  internal func startRecording() {
    pacer.restartFrom(position: playhead.position)
    started = true
  }

  internal func read(_ buffer: UnsafeMutablePointer<UInt8>, offset: Int, size: Int) -> Int {
    if !started {
      return 0
    }
    pacer.waitUntilDue(position: playhead.position)

    let chunkBytes = min(size, wavFile.countRemainingBytesFrom(position: playhead.position))
    if chunkBytes <= 0 {
      pacer.waitOneBufferDuration(bufferLength: size)

      return 0
    }

    do {
      let read = try wavFile.readAt(position: playhead.position, buffer: buffer, offset: offset, length: chunkBytes)
      playhead.moveForward(by: read)

      return read
    } catch {
      // Isomorphic with Android: an IO failure surfaces as the read-error signal (-1)
      return -1
    }
  }

  internal func stopRecording() {
    started = false
  }
}
#endif
