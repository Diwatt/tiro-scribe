package expo.modules.ondevicespeech.Platform

import android.os.ParcelFileDescriptor
import android.util.Log

/** The pipe the recognizer reads its PCM from: the engine hands the read side
 * to the intent and the write side to the PCM writer, and closes both on
 * teardown. */
internal class SpeechAudioPipe private constructor(
  internal val readSide: ParcelFileDescriptor,
  internal val writeSide: ParcelFileDescriptor,
) {
  internal fun close() {
    closeOf(readSide)
    closeOf(writeSide)
  }

  private fun closeOf(parcel: ParcelFileDescriptor) {
    try {
      parcel.close()
    } catch (error: Throwable) {
      Log.d(TAG, "pipe close ignored: ${error.message}")
    }
  }

  companion object {
    internal const val READ_SIDE = 0
    internal const val WRITE_SIDE = 1
    private const val TAG = "OnDeviceSpeech"

    internal fun create(): SpeechAudioPipe {
      val created = ParcelFileDescriptor.createPipe()

      return SpeechAudioPipe(created[READ_SIDE], created[WRITE_SIDE])
    }
  }
}
