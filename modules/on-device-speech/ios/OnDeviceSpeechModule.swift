import ExpoModulesCore

/**
 * Expo module exposing the iOS 26 on-device speech transcriber (docs/LIVE_PIPELINE.md
 * § 5). The module, the session, the event relay, the normalizer and the models are
 * the Android twins; each platform adds the adapters its API needs (analyzer stream,
 * module preset).
 */
@available(iOS 26, *)
public class OnDeviceSpeechModule: Module {
  private var session: OnDeviceSpeechSession?

  public func definition() -> ModuleDefinition {
    Name("OnDeviceSpeech")
    Events(
      SpeechEventPublisher.PARTIAL_EVENT,
      SpeechEventPublisher.STATEMENT_EVENT,
      SpeechEventPublisher.ERROR_EVENT,
      SpeechEventPublisher.END_EVENT
    )

    OnDestroy {
      self.session?.stop()
      self.session = nil
    }

    AsyncFunction("getAvailability") { (locale: String, engine: String) in
      return await SpeechAssetInventory().getAvailabilityOf(locale: locale, engine: SpeechEngine.of(value: engine)).toMap()
    }

    AsyncFunction("requestLanguageAssets") { (locale: String, engine: String) in
      return try await SpeechAssetInventory().install(locale: locale, engine: SpeechEngine.of(value: engine)).rawValue
    }

    AsyncFunction("startTranscription") { (filePath: String, locale: String, options: [String: Any]) in
      if let running = self.session, running.isRunning {
        throw SpeechException(message: "A transcription session is already running", code: .sessionBusy)
      }
      let created = OnDeviceSpeechSession(engine: SpeechTranscriptionEngine(), eventHandler: self.makePublisher())
      self.session = created
      try await created.start(filePath: filePath, locale: locale, options: TranscriptionOptions.of(payload: options))
    }

    AsyncFunction("stop") {
      self.session?.stop()
    }

    AsyncFunction("startStream") { (locale: String, options: [String: Any]) in
      if let running = self.session, running.isRunning {
        throw SpeechException(message: "A transcription session is already running", code: .sessionBusy)
      }
      let created = OnDeviceSpeechSession(engine: SpeechTranscriptionEngine(), eventHandler: self.makePublisher())
      self.session = created
      try await created.startStream(locale: locale, options: TranscriptionOptions.of(payload: options))
    }

    AsyncFunction("pushPcm") { (data: Data) in
      try self.session?.pushPcm(data)
    }

    AsyncFunction("finishStream") {
      self.session?.finishStream()
    }
  }

  private func makePublisher() -> SpeechEventPublisher {
    return SpeechEventPublisher { [weak self] name, payload in
      self?.sendEvent(name, payload)
    }
  }
}
