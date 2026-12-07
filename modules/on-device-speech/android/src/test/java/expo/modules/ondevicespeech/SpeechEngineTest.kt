package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechEngine
import org.junit.Assert.assertEquals
import org.junit.Test

internal class SpeechEngineTest {
  @Test
  fun `maps a known value`() {
    assertEquals(SpeechEngine.DictationTranscriber, SpeechEngine.of("dictation-transcriber"))
    assertEquals(SpeechEngine.SpeechTranscriber, SpeechEngine.of("speech-transcriber"))
  }

  @Test
  fun `falls back to the speech transcriber on an unknown or missing value`() {
    assertEquals(SpeechEngine.SpeechTranscriber, SpeechEngine.of("unknown"))
    assertEquals(SpeechEngine.SpeechTranscriber, SpeechEngine.of(null))
  }
}
