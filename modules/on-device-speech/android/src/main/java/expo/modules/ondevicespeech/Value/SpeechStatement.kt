package expo.modules.ondevicespeech.Value

/** One finalized statement of the OS engine: text, audio bounds and words. */
internal data class SpeechStatement(
  val text: String,
  val startMs: Long,
  val endMs: Long,
  val words: List<SpeechWord>,
) {
  internal fun toMap(): Map<String, Any> = mapOf(
    "text" to text,
    "startMs" to startMs,
    "endMs" to endMs,
    "words" to words.map { word -> word.toMap() },
  )
}
