package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechWord
import org.junit.Assert.assertEquals
import org.junit.Test

internal class SpeechWordNormalizerTest {
  private val normalizer = SpeechWordNormalizer()

  @Test
  fun `trims the text and drops blank words`() {
    val words = normalizer.normalize(
      listOf(SpeechWord("  bonjour ", 0, 400, 0.9), SpeechWord("   ", 400, 500, 0.9)),
      1000,
    )

    assertEquals(1, words.size)
    assertEquals("bonjour", words[0].text)
    assertEquals(400, words[0].endMs)
  }

  @Test
  fun `keeps a known end untouched`() {
    val words = normalizer.normalize(listOf(SpeechWord("bonjour", 100, 600, 0.9)), 1000)

    assertEquals(600, words[0].endMs)
  }

  @Test
  fun `closes an unknown end on the next word start`() {
    val words = normalizer.normalize(
      listOf(SpeechWord("bonjour", 100, 0, 0.9), SpeechWord("monde", 700, 1200, 0.8)),
      1400,
    )

    assertEquals(700, words[0].endMs)
    assertEquals(1200, words[1].endMs)
  }

  @Test
  fun `closes the last unknown end on the statement end`() {
    val words = normalizer.normalize(listOf(SpeechWord("bonjour", 100, 0, 0.9)), 1400)

    assertEquals(1400, words[0].endMs)
  }

  @Test
  fun `never ends before the word start`() {
    val words = normalizer.normalize(listOf(SpeechWord("bonjour", 900, 0, 0.9)), 500)

    assertEquals(900, words[0].endMs)
  }
}
