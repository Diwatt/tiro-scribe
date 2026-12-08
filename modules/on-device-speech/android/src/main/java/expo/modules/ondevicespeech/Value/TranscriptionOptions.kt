package expo.modules.ondevicespeech.Value

/** What one bench run asks of the engine: which engine, how the Android
 * file feed is paced (burst or real time) and segmented (per-utterance final
 * results, mandatory for long fixtures), and whether iOS drives the analyzer
 * through the platform file API instead of our PCM pipe (diagnostic, ignored
 * here). */
internal data class TranscriptionOptions(
  val engine: SpeechEngine,
  val pacedRealTime: Boolean,
  val segmentedSession: Boolean,
  val isNativeFileFeed: Boolean,
) {
  companion object {
    internal fun of(payload: Map<String, Any?>): TranscriptionOptions = TranscriptionOptions(
      engine = SpeechEngine.of(payload["engine"] as? String),
      pacedRealTime = payload["pacedRealTime"] as? Boolean ?: false,
      segmentedSession = payload["segmentedSession"] as? Boolean ?: true,
      isNativeFileFeed = payload["isNativeFileFeed"] as? Boolean ?: false,
    )
  }
}
