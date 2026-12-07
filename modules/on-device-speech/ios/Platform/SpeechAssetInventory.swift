import Foundation
import Speech

/** iOS language-pack adapter: reads and installs the on-device packs through
 * AssetInventory; the pack must be installed before an offline run, the
 * install itself is the one-time online step the bench performs outside
 * airplane mode. */
@available(iOS 26, *)
internal struct SpeechAssetInventory {
  internal func getAvailabilityOf(locale: String) async -> SpeechAvailability {
    let status = await AssetInventory.status(forModules: [getModuleOf(locale: locale)])

    return getAvailabilityOf(status: status, locale: locale)
  }

  internal func install(locale: String) async throws -> SpeechAssetStatus {
    let module = getModuleOf(locale: locale)
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
      try await request.downloadAndInstall()
    }
    let status = await AssetInventory.status(forModules: [module])

    return getAvailabilityOf(status: status, locale: locale).status
  }

  private func getAvailabilityOf(status: AssetInventory.Status, locale: String) -> SpeechAvailability {
    switch status {
    case .installed:
      return SpeechAvailability(isOnDeviceAvailable: true, status: .installed, installedLanguages: [locale], pendingLanguages: [])
    case .downloading:
      return SpeechAvailability(isOnDeviceAvailable: true, status: .downloading, installedLanguages: [], pendingLanguages: [locale])
    case .supported:
      return SpeechAvailability(isOnDeviceAvailable: true, status: .supported, installedLanguages: [], pendingLanguages: [])
    default:
      return SpeechAvailability(isOnDeviceAvailable: false, status: .unsupported, installedLanguages: [], pendingLanguages: [])
    }
  }

  private func getModuleOf(locale: String) -> any SpeechModule {
    return SpeechTranscriber(
      locale: Locale(identifier: locale),
      transcriptionOptions: [],
      reportingOptions: [],
      attributeOptions: []
    )
  }
}
