package expo.modules.ondevicespeech.Value

/** What one bench run asks of the engine: which engine, and how the Android
 * file feed is paced (burst or real time) and segmented (per-utterance final
 * results, mandatory for long fixtures). The flags cross the shared contract;
 * iOS always streams through the analyzer. */
internal data class TranscriptionOptions(
  val engine: SpeechEngine,
  val pacedRealTime: Boolean,
  val segmentedSession: Boolean,
) {
  companion object {
    internal fun of(payload: Map<String, Any?>): TranscriptionOptions = TranscriptionOptions(
      engine = SpeechEngine.of(payload["engine"] as? String),
      pacedRealTime = payload["pacedRealTime"] as? Boolean ?: false,
      segmentedSession = payload["segmentedSession"] as? Boolean ?: true,
    )
  }
}
