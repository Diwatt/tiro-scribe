package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Platform.SpeechStreamWriter
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test

/** The stream writer: it forwards the pushed PCM untouched and closes the pipe
 * exactly once, which is what tells the recognizer the audio ended. */
class SpeechStreamWriterTest {
  @Test
  fun writesEveryPushedChunkInOrder() {
    val output = ByteArrayOutputStream()
    val writer = SpeechStreamWriter(output) {}

    writer.write(byteArrayOf(1, 2))
    writer.write(byteArrayOf(3))

    assertArrayEquals(byteArrayOf(1, 2, 3), output.toByteArray())
  }

  @Test
  fun ignoresAnEmptyChunk() {
    val output = ByteArrayOutputStream()
    val writer = SpeechStreamWriter(output) {}

    writer.write(ByteArray(0))

    assertEquals(0, output.size())
  }

  @Test
  fun reportsTheCloseExactlyOnce() {
    var nbClosed = 0
    val writer = SpeechStreamWriter(ByteArrayOutputStream()) { nbClosed += 1 }

    writer.close()
    writer.close()

    assertEquals(1, nbClosed)
  }

  @Test
  fun dropsTheChunksPushedAfterTheClose() {
    val output = ByteArrayOutputStream()
    val writer = SpeechStreamWriter(output) {}

    writer.close()
    writer.write(byteArrayOf(9))

    assertEquals(0, output.size())
  }
}
