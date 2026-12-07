package expo.modules.ondevicespeech.Value

/** One word with its audio bounds in ms and the engine confidence. */
internal data class SpeechWord(
  val text: String,
  val startMs: Long,
  val endMs: Long,
  val confidence: Double,
) {
  internal fun toMap(): Map<String, Any> = mapOf(
    "text" to text,
    "startMs" to startMs,
    "endMs" to endMs,
    "confidence" to confidence,
  )
}
