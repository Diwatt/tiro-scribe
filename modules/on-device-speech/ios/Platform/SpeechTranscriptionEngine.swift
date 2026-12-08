import AVFAudio
import Foundation
import Speech

/** iOS transcription engine: the adapter that orchestrates SpeechAnalyzer
 * behind the shared session contract. The analyzer input, the PCM writer, the
 * result listener and the locale reservation each live in their own class; the
 * language asset is verified installed before analysis (the bench runs
 * offline) and its reservation is released on every exit path. */
@available(iOS 26, *)
internal final class SpeechTranscriptionEngine: @unchecked Sendable {
  private var analyzerInput: SpeechAnalyzerInput?
  private var eventHandler: SpeechEventHandler?
  private var fileInput: SpeechFileInput?
  private var hasEnded = false
  private var hasStarted = false
  private var listener: SpeechRecognitionListener?
  private var onFinished: (@Sendable () -> Void)?
  private var pcmWriter: SpeechPcmWriter?
  private let reservation = SpeechLocaleReservation()

  internal var isRunning: Bool {
    return hasStarted && !hasEnded
  }

  /** @throws {SpeechException} when the file is unreadable, the pack is not
   * installed or the device exposes no compatible format. */
  internal func start(
    filePath: String,
    locale: String,
    options: TranscriptionOptions,
    eventHandler: SpeechEventHandler,
    onFinished: @escaping @Sendable () -> Void
  ) async throws {
    self.eventHandler = eventHandler
    self.listener = SpeechRecognitionListener(
      emitter: SpeechResultEmitter(eventHandler: eventHandler),
      eventHandler: eventHandler,
      onFinished: { [weak self] in self?.finish() }
    )
    self.onFinished = onFinished
    self.hasStarted = true
    self.hasEnded = false
    do {
      try await startOf(file: getAudioFileOf(filePath), locale: locale, options: options)
    } catch {
      self.hasEnded = true
      throw error
    }
  }

  /** Stops the session: the analyzer is cancelled, the feed stops, the locale
   * reservation is released and onFinished fires once. */
  internal func stop() {
    finish()
  }

  private func finish() {
    guard !hasEnded else {
      return
    }
    hasEnded = true
    analyzerInput?.stop()
    analyzerInput = nil
    fileInput?.stop()
    fileInput = nil
    pcmWriter?.stop()
    pcmWriter = nil
    listener?.stop()
    listener = nil
    reservation.release()
    onFinished?()
  }

  private func getAudioFileOf(_ filePath: String) throws -> AVAudioFile {
    guard let audioFile = try? AVAudioFile(forReading: URL(fileURLWithPath: filePath)) else {
      throw SpeechException(message: "The audio file could not be read", code: .unsupportedFile)
    }

    return audioFile
  }

  private func startFeedOf(file: AVAudioFile, into input: SpeechAnalyzerInput) {
    let createdWriter = SpeechPcmWriter()
    pcmWriter = createdWriter
    createdWriter.start(file: file, format: input.format, target: input.target, onFailed: { [weak self] error in
      self?.eventHandler?.onError(code: .feedFailed, message: error.localizedDescription)
      self?.finish()
    })
  }

  private func startFileFeedOf<Module: SpeechModule>(file: AVAudioFile, module: Module) {
    let createdInput = SpeechFileInput.of(module: module)
    fileInput = createdInput
    createdInput.start(file: file, onFailed: { [weak self] error in
      self?.eventHandler?.onError(code: .engineFailed, message: error.localizedDescription)
      self?.finish()
    })
  }

  private func startOf(file: AVAudioFile, locale: String, options: TranscriptionOptions) async throws {
    let localeObject = Locale(identifier: locale)
    switch options.engine {
    case .dictationTranscriber:
      try await startSessionOf(DictationTranscriber(benchLocale: localeObject), file: file, options: options)
    case .speechTranscriber:
      try await startSessionOf(SpeechTranscriber(benchLocale: localeObject), file: file, options: options)
    }
    await reservation.reserve(locale: localeObject)
  }

  private func startSessionOf<Module: SpeechModule>(_ module: Module, file: AVAudioFile, options: TranscriptionOptions) async throws
  where Module.Result: SpeechTextResult {
    let status = await AssetInventory.status(forModules: [module])
    guard status == .installed else {
      throw SpeechException(message: "The language pack is not installed: run the asset request before the offline run", code: .assetNotInstalled)
    }
    listener?.start(module: module)
    if options.isNativeFileFeed {
      startFileFeedOf(file: file, module: module)
      return
    }
    let input = try await SpeechAnalyzerInput.of(module: module)
    analyzerInput = input
    input.start(onFailed: { [weak self] error in
      self?.eventHandler?.onError(code: .engineFailed, message: error.localizedDescription)
      self?.finish()
    })
    startFeedOf(file: file, into: input)
  }
}
