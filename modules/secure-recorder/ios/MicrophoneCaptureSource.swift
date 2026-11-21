import Foundation

/**
 * The microphone pull source: fills the Pipeline buffers from the AudioRecord
 * (isomorphic with Android MicrophoneCaptureSource).
 *
 * stopRecording() carries the AudioRecorder stop+release semantics (conditional
 * stop, idempotent release) so a Session never touches the AudioRecord directly
 * - the capture source is the same boundary for the microphone and the dev synthetic.
 */
internal final class MicrophoneCaptureSource: CaptureSource {
  private let record: AudioRecord
  private let audioRecorder: AudioRecorder

  internal init(record: AudioRecord, audioRecorder: AudioRecorder) {
    self.record = record
    self.audioRecorder = audioRecorder
  }

  internal func startRecording() throws {
    try record.startRecording()
  }

  internal func read(_ buffer: UnsafeMutablePointer<UInt8>, offset: Int, size: Int) -> Int {
    return record.read(buffer, offset: offset, size: size)
  }

  internal func stopRecording() {
    audioRecorder.stop(record: record)
  }
}
