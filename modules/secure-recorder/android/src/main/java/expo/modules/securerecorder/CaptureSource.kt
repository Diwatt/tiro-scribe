package expo.modules.securerecorder

/**
 * The pull source a recording session reads its PCM bytes from.
 *
 * The microphone is the production implementation (MicrophoneCaptureSource); the
 * dev-only variant adds the synthetic WAV source (SyntheticMicrophone, refused on
 * a non-debuggable app) behind this same contract, so a session consumes
 * identical buffers whichever source feeds it. The pipeline never sees the
 * difference: startRecording() arms the source, read() fills one buffer (blocking
 * like a real capture), stopRecording() releases it idempotently.
 */
internal interface CaptureSource {
  fun startRecording()

  fun read(buffer: ByteArray, offset: Int, length: Int): Int

  fun stopRecording()
}
