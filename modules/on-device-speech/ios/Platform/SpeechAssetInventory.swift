import Foundation
import Speech

/** iOS language-pack adapter: reads and installs the on-device packs through
 * AssetInventory. The probe builds the same preset the engine runs, so
 * AssetInventory accepts the configuration; the requested engine drives both
 * the module and the capability answer (SpeechTranscriber.isAvailable and the
 * supported locales), which tells a missing pack apart from an unsupported
 * device or locale. The install itself is the one-time online step the bench
 * performs outside airplane mode. */
@available(iOS 26, *)
internal struct SpeechAssetInventory {
  internal func getAvailabilityOf(locale: String, engine: SpeechEngine) async -> SpeechAvailability {
    let localeObject = Locale(identifier: locale)
    let module = moduleOf(locale: localeObject, engine: engine)
    let status = await AssetInventory.status(forModules: [module])
    let isAvailable = await isAvailableOf(engine: engine, locale: localeObject)
    let supportedLocales = await getSupportedLocalesOf(engine: engine)

    return getAvailabilityOf(
      status: status,
      locale: locale,
      isAvailable: isAvailable,
      supportedLocales: supportedLocales
    )
  }

  internal func install(locale: String, engine: SpeechEngine) async throws -> SpeechAssetStatus {
    let module = moduleOf(locale: Locale(identifier: locale), engine: engine)
    if let request = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
      try await request.downloadAndInstall()
    }
    let status = await AssetInventory.status(forModules: [module])

    return getStatusOf(status)
  }

  private func getAvailabilityOf(
    status: AssetInventory.Status,
    locale: String,
    isAvailable: Bool,
    supportedLocales: [Locale]
  ) -> SpeechAvailability {
    let supportedLanguages = supportedLocales.map { supportedLocale in supportedLocale.identifier }
    switch status {
    case .installed:
      return SpeechAvailability(isOnDeviceAvailable: isAvailable, status: .installed, installedLanguages: [locale], pendingLanguages: [], supportedLanguages: supportedLanguages)
    case .downloading:
      return SpeechAvailability(isOnDeviceAvailable: isAvailable, status: .downloading, installedLanguages: [], pendingLanguages: [locale], supportedLanguages: supportedLanguages)
    case .supported:
      return SpeechAvailability(isOnDeviceAvailable: isAvailable, status: .supported, installedLanguages: [], pendingLanguages: [], supportedLanguages: supportedLanguages)
    default:
      return SpeechAvailability(isOnDeviceAvailable: false, status: .unsupported, installedLanguages: [], pendingLanguages: [], supportedLanguages: [])
    }
  }

  private func getStatusOf(_ status: AssetInventory.Status) -> SpeechAssetStatus {
    switch status {
    case .installed:
      return .installed
    case .downloading:
      return .downloading
    case .supported:
      return .supported
    default:
      return .unsupported
    }
  }

  private func getSupportedLocalesOf(engine: SpeechEngine) async -> [Locale] {
    switch engine {
    case .dictationTranscriber:
      return await DictationTranscriber.supportedLocales
    case .speechTranscriber:
      return await SpeechTranscriber.supportedLocales
    }
  }

  /** SpeechTranscriber exposes a device-level `isAvailable`; DictationTranscriber
   * only answers through its supported locales, so the locale check is the
   * common floor for both. */
  private func isAvailableOf(engine: SpeechEngine, locale: Locale) async -> Bool {
    switch engine {
    case .dictationTranscriber:
      return await DictationTranscriber.supportedLocale(equivalentTo: locale) != nil
    case .speechTranscriber:
      guard SpeechTranscriber.isAvailable else {
        return false
      }

      return await SpeechTranscriber.supportedLocale(equivalentTo: locale) != nil
    }
  }

  private func moduleOf(locale: Locale, engine: SpeechEngine) -> any SpeechModule {
    return engine.moduleOf(locale: locale)
  }
}
