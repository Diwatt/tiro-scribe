import Foundation

/** What the device answers before a run: whether the on-device engine exists
 * and where the language pack stands. */
internal struct SpeechAvailability: Equatable, Sendable {
  internal let isOnDeviceAvailable: Bool
  internal let status: SpeechAssetStatus
  internal let installedLanguages: [String]
  internal let pendingLanguages: [String]
  internal let supportedLanguages: [String]

  internal func toMap() -> [String: Any] {
    return [
      "isOnDeviceAvailable": isOnDeviceAvailable,
      "status": status.rawValue,
      "installedLanguages": installedLanguages,
      "pendingLanguages": pendingLanguages,
      "supportedLanguages": supportedLanguages,
    ]
  }
}
