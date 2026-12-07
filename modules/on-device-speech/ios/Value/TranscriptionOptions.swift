import Foundation

/** What one bench run asks of the engine: which engine, and how the Android
 * file feed is paced (burst or real time) and segmented (per-utterance final
 * results, mandatory for long fixtures). The flags cross the shared contract;
 * iOS always streams through the analyzer. */
internal struct TranscriptionOptions: Equatable, Sendable {
  internal let engine: SpeechEngine
  internal let pacedRealTime: Bool
  internal let segmentedSession: Bool

  internal static func of(payload: [String: Any]) -> TranscriptionOptions {
    return TranscriptionOptions(
      engine: SpeechEngine.of(value: payload["engine"] as? String),
      pacedRealTime: payload["pacedRealTime"] as? Bool ?? false,
      segmentedSession: payload["segmentedSession"] as? Bool ?? true
    )
  }
}
