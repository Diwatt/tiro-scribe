import Foundation

/** What one bench run asks of the engine: which engine, how the Android
 * file feed is paced (burst or real time) and segmented (per-utterance final
 * results, mandatory for long fixtures), and whether the analyzer reads the
 * file itself instead of our PCM pipe (diagnostic). */
internal struct TranscriptionOptions: Equatable, Sendable {
  internal let engine: SpeechEngine
  internal let isNativeFileFeed: Bool
  internal let pacedRealTime: Bool
  internal let segmentedSession: Bool

  internal static func of(payload: [String: Any]) -> TranscriptionOptions {
    return TranscriptionOptions(
      engine: SpeechEngine.of(value: payload["engine"] as? String),
      isNativeFileFeed: payload["isNativeFileFeed"] as? Bool ?? false,
      pacedRealTime: payload["pacedRealTime"] as? Bool ?? false,
      segmentedSession: payload["segmentedSession"] as? Bool ?? true
    )
  }
}
