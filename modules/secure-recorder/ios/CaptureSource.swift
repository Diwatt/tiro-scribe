import Foundation

/**
 * The pull source a recording session reads its PCM bytes from (isomorphic
 * with Android CaptureSource).
 *
 * The microphone is the production implementation (MicrophoneCaptureSource);
 * the debug build adds the synthetic WAV source (SyntheticMicrophone, compiled
 * only under DEBUG) behind this same contract, so a session consumes identical
 * buffers whichever source feeds it. The pipeline never sees the difference:
 * startRecording() arms the source, read() fills one buffer (blocking like a
 * real capture), stopRecording() releases it idempotently.
 */
internal protocol CaptureSource: AudioRecordProtocol {
  func startRecording() throws

  func stopRecording()
}
