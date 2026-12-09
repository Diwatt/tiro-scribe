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
  private var eventHandler: SpeechEventReceiver?
  private var fileInput: SpeechFileInput?
  private var hasEnded = false
  private var hasStarted = false
  private var listener: SpeechRecognitionListener?
  private var onFinished: (@Sendable () -> Void)?
  private var pcmWriter: SpeechPcmWriter?
  private var streamWriter: SpeechStreamWriter?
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
    eventHandler: SpeechEventReceiver,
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
      try await startRun(file: getAudioFileOf(filePath), locale: locale, options: options)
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

  /** Opens a streaming run: the analyzer input and its event listener are in
   * place, the caller feeds the PCM through pushPcm. */
  internal func startStream(
    locale: String,
    options: TranscriptionOptions,
    eventHandler: SpeechEventReceiver,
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
      try await startStreamRun(locale: locale, options: options)
    } catch {
      self.hasEnded = true
      throw error
    }
  }

  /** @throws {SpeechException} FEED_FAILED when no stream run is open. */
  internal func pushPcm(_ bytes: Data) throws {
    guard let writer = streamWriter else {
      throw SpeechException(message: "No speech stream is running", code: .feedFailed)
    }
    try writer.push(bytes)
  }

  /** Closes the stream input: the analyzer finalizes and the end event follows. */
  internal func finishStream() {
    streamWriter?.finish()
    streamWriter = nil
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
    streamWriter?.finish()
    streamWriter = nil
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

  private func startFeed(file: AVAudioFile, into input: SpeechAnalyzerInput) {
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

  private func startRun(file: AVAudioFile, locale: String, options: TranscriptionOptions) async throws {
    let localeObject = Locale(identifier: locale)
    switch options.engine {
    case .dictationTranscriber:
      try await startSessionOf(DictationTranscriber(benchLocale: localeObject), file: file, options: options)
    case .speechTranscriber:
      try await startSessionOf(SpeechTranscriber(benchLocale: localeObject), file: file, options: options)
    }
    await reservation.reserve(locale: localeObject)
  }

  private func startStreamRun(locale: String, options: TranscriptionOptions) async throws {
    let localeObject = Locale(identifier: locale)
    switch options.engine {
    case .dictationTranscriber:
      try await startStreamSession(DictationTranscriber(benchLocale: localeObject))
    case .speechTranscriber:
      try await startStreamSession(SpeechTranscriber(benchLocale: localeObject))
    }
    await reservation.reserve(locale: localeObject)
  }

  private func startStreamSession<Module: SpeechModule>(_ module: Module) async throws
  where Module.Result: SpeechTextResult {
    let status = await AssetInventory.status(forModules: [module])
    guard status == .installed else {
      throw SpeechException(message: "The language pack is not installed: run the asset request before the offline run", code: .assetNotInstalled)
    }
    listener?.start(module: module)
    let input = try await SpeechAnalyzerInput.of(module: module)
    analyzerInput = input
    input.start(onFailed: { [weak self] error in
      self?.eventHandler?.onError(code: .engineFailed, message: error.localizedDescription)
      self?.finish()
    })
    streamWriter = try SpeechStreamWriter.of(format: input.format, target: input.target)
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
    startFeed(file: file, into: input)
  }
}
