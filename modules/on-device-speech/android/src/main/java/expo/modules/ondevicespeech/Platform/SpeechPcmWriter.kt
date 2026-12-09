package expo.modules.ondevicespeech.Platform

import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.Log
import expo.modules.ondevicespeech.Platform.Value.WavPcmFormat
import java.io.FileOutputStream

/** Writes the captured WAV PCM into the recognizer's pipe at the requested
 * pace (burst or real time). Closing the write side tells the recognizer the
 * stream ended, and the callback lets the engine decide when to close the
 * session. */
internal class SpeechPcmWriter(
  private val writeParcel: ParcelFileDescriptor,
  private val audioBytes: ByteArray,
  private val format: WavPcmFormat,
  private val pacedRealTime: Boolean,
  private val onExhausted: () -> Unit,
) {
  private var thread: Thread? = null

  internal fun start() {
    thread = Thread { writePcm() }.apply { start() }
  }

  internal fun stop() {
    thread?.interrupt()
    thread = null
  }

  private fun writePcm() {
    try {
      ParcelFileDescriptor.AutoCloseOutputStream(writeParcel).use { output ->
        writeChunks(output)
      }
    } catch (error: Throwable) {
      // the recognizer went away: its own onError/end already reported it
      Log.d(TAG, "feed stopped: ${error.message}")
    } finally {
      onExhausted()
    }
  }

  private fun writeChunks(output: FileOutputStream) {
    val bytesPerSecond = format.sampleRateHz * (format.bitsPerSample / 8) * format.channelCount
    val chunkBytes = bytesPerSecond / PACE_SLICES_PER_SECOND
    val dataEnd = format.dataOffsetBytes + format.dataSizeBytes
    var cursor = format.dataOffsetBytes
    val startedAt = SystemClock.elapsedRealtime()
    while (cursor < dataEnd) {
      val end = minOf(cursor + chunkBytes, dataEnd)
      output.write(audioBytes, cursor, end - cursor)
      cursor = end
      if (pacedRealTime) {
        val audioElapsedMs = (cursor - format.dataOffsetBytes).toLong() * 1000L / bytesPerSecond
        val waitMs = audioElapsedMs - (SystemClock.elapsedRealtime() - startedAt)
        if (waitMs > 0) {
          Thread.sleep(waitMs)
        }
      }
    }
    output.flush()
  }

  companion object {
    private const val TAG = "OnDeviceSpeech"
    private const val PACE_SLICES_PER_SECOND = 10
  }
}
