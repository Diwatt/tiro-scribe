package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechErrorCode
import expo.modules.ondevicespeech.Value.SpeechStatement
import expo.modules.ondevicespeech.Value.SpeechWord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

internal class SpeechEventPublisherTest {
  private val names = mutableListOf<String>()
  private val payloads = mutableListOf<Map<String, Any>>()
  private val publisher = SpeechEventPublisher { name, payload ->
    names.add(name)
    payloads.add(payload)
  }

  @Test
  fun `publishes the end event`() {
    publisher.onEnd()

    assertEquals(listOf(SpeechEventPublisher.END_EVENT), names)
    assertTrue(payloads.single().isEmpty())
  }

  @Test
  fun `publishes the error code and message`() {
    publisher.onError(SpeechErrorCode.AssetNotInstalled, "boom")

    assertEquals(listOf(SpeechEventPublisher.ERROR_EVENT), names)
    assertEquals("ASSET_NOT_INSTALLED", payloads.single()["code"])
    assertEquals("boom", payloads.single()["message"])
  }

  @Test
  fun `publishes the hypothesis text`() {
    publisher.onPartial("bonjour")

    assertEquals(listOf(SpeechEventPublisher.PARTIAL_EVENT), names)
    assertEquals("bonjour", payloads.single()["text"])
  }

  @Test
  fun `publishes the statement map`() {
    val statement = SpeechStatement("bonjour", 0, 500, listOf(SpeechWord("bonjour", 0, 500, 0.9)))

    publisher.onStatement(statement)

    assertEquals(listOf(SpeechEventPublisher.STATEMENT_EVENT), names)
    assertEquals(statement.toMap(), payloads.single())
  }
}
