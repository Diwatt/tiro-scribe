package expo.modules.securerecorder

import android.media.AudioRecord

/**
 * The microphone pull source: fills the Pipeline buffers from the AudioRecord.
 *
 * stopRecording() carries the AudioRecorder stop+release semantics (conditional
 * stop, idempotent release) so a Session never touches the AudioRecord directly -
 * the capture source is the same boundary for the microphone and the dev synthetic.
 */
internal class MicrophoneCaptureSource(
  private val record: AudioRecord,
  private val audioRecorder: AudioRecorder,
) : CaptureSource {
  override fun startRecording() {
    record.startRecording()
  }

  override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
    return record.read(buffer, offset, length)
  }

  override fun stopRecording() {
    audioRecorder.stop(record)
  }
}
