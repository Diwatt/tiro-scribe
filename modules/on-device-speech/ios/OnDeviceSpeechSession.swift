import Foundation

/** One transcription session: the shared lifecycle around the platform engine.
 * It owns the single end of the event stream - stop, natural end and failure
 * all converge to one onEnd - and knows the engine only through its contract. */
@available(iOS 26, *)
internal final class OnDeviceSpeechSession: @unchecked Sendable {
  private let engine: SpeechTranscriptionEngine
  private let eventHandler: SpeechEventReceiver
  private var hasEnded = false

  internal init(engine: SpeechTranscriptionEngine, eventHandler: SpeechEventReceiver) {
    self.engine = engine
    self.eventHandler = eventHandler
  }

  internal var isRunning: Bool {
    return engine.isRunning && !hasEnded
  }

  internal func start(filePath: String, locale: String, options: TranscriptionOptions) async throws {
    hasEnded = false
    try await engine.start(
      filePath: filePath,
      locale: locale,
      options: options,
      eventHandler: eventHandler,
      onFinished: { [weak self] in self?.finish() }
    )
  }

  internal func stop() {
    engine.stop()
    finish()
  }

  internal func startStream(locale: String, options: TranscriptionOptions) async throws {
    hasEnded = false
    try await engine.startStream(
      locale: locale,
      options: options,
      eventHandler: eventHandler,
      onFinished: { [weak self] in self?.finish() }
    )
  }

  internal func pushPcm(_ bytes: Data) throws {
    try engine.pushPcm(bytes)
  }

  internal func finishStream() {
    engine.finishStream()
  }

  private func finish() {
    guard !hasEnded else {
      return
    }
    hasEnded = true
    eventHandler.onEnd()
  }
}
