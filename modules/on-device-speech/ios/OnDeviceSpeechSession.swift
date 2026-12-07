import Foundation

/** One transcription session: the shared lifecycle around the platform engine.
 * It owns the single end of the event stream - stop, natural end and failure
 * all converge to one onEnd - and knows the engine only through its contract. */
@available(iOS 26, *)
internal final class OnDeviceSpeechSession: @unchecked Sendable {
  private let engine: SpeechTranscriptionEngine
  private let eventHandler: SpeechEventHandler
  private var hasEnded = false

  internal init(engine: SpeechTranscriptionEngine, eventHandler: SpeechEventHandler) {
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

  private func finish() {
    guard !hasEnded else {
      return
    }
    hasEnded = true
    eventHandler.onEnd()
  }
}
