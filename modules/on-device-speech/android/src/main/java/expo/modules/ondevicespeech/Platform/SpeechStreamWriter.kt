package expo.modules.ondevicespeech.Platform

import java.io.OutputStream

/** Writes the PCM the caller pushes chunk by chunk (16 kHz mono int16) into the
 * recognizer pipe; close() ends the input so the engine finalizes the run. Every
 * write is serialized: a close never interleaves with a chunk in flight. */
internal class SpeechStreamWriter(
  private val output: OutputStream,
  private val onClosed: () -> Unit,
) {
  private val lock = Any()
  private var isClosed = false

  internal fun write(bytes: ByteArray) {
    if (bytes.isEmpty()) {
      return
    }
    synchronized(lock) {
      if (isClosed) {
        return
      }
      output.write(bytes)
    }
  }

  internal fun close() {
    synchronized(lock) {
      if (isClosed) {
        return
      }
      isClosed = true
      try {
        output.flush()
      } finally {
        output.close()
      }
    }
    onClosed()
  }
}
