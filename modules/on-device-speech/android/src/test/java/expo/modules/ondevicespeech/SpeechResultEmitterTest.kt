package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechWord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

internal class SpeechResultEmitterTest {
  private val handler = RecordingSpeechEventReceiver()
  private val emitter = SpeechResultEmitter(handler)

  @Test
  fun `does not emit an empty hypothesis`() {
    emitter.emitHypothesis("")

    assertTrue(handler.hypotheses.isEmpty())
  }

  @Test
  fun `emits a non empty hypothesis`() {
    emitter.emitHypothesis("bonjour")

    assertEquals(listOf("bonjour"), handler.hypotheses)
  }

  @Test
  fun `does not emit a statement without text nor words`() {
    emitter.emitStatement("", emptyList(), 0, 0)

    assertTrue(handler.statements.isEmpty())
  }

  @Test
  fun `keeps the known bounds of the words`() {
    emitter.emitStatement("bonjour", listOf(SpeechWord("bonjour", 100, 600, 0.9)), 0, 1000)

    assertEquals(100L, handler.statements.single().startMs)
    assertEquals(600L, handler.statements.single().endMs)
  }

  @Test
  fun `closes an unknown end on the fallback end`() {
    emitter.emitStatement("bonjour", listOf(SpeechWord("bonjour", 100, 0, 0.9)), 0, 1400)

    assertEquals(1400L, handler.statements.single().words.single().endMs)
    assertEquals(1400L, handler.statements.single().endMs)
  }

  @Test
  fun `falls back to the given bounds when the statement has no words`() {
    emitter.emitStatement("bonjour", emptyList(), 500, 900)

    assertEquals(500L, handler.statements.single().startMs)
    assertEquals(900L, handler.statements.single().endMs)
  }
}
