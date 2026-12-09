import Foundation
import Speech

/** Consumes the analyzer result stream, extracts the text and the word runs and
 * forwards them to the shared emitter; it asks the engine to finish when the
 * stream ends or fails. */
@available(iOS 26, *)
internal final class SpeechRecognitionListener: @unchecked Sendable {
  private let emitter: SpeechResultEmitter
  private let eventHandler: SpeechEventReceiver
  private let extractor: RecognitionResultReader
  private let onFinished: @Sendable () -> Void
  private var resultsTask: Task<Void, Never>?

  internal init(
    emitter: SpeechResultEmitter,
    eventHandler: SpeechEventReceiver,
    onFinished: @escaping @Sendable () -> Void,
    extractor: RecognitionResultReader = RecognitionResultReader()
  ) {
    self.emitter = emitter
    self.eventHandler = eventHandler
    self.extractor = extractor
    self.onFinished = onFinished
  }

  internal func start<Module: SpeechModule>(module: Module) where Module.Result: SpeechTextResult {
    resultsTask = Task { [self] in
      do {
        for try await result in module.results {
          let attributed = result.text
          if result.isFinal {
            emitter.emitStatement(
              text: String(attributed.characters),
              words: extractor.getWordsOf(attributed),
              fallbackStartMs: RecognitionResultReader.getMillisecondsOf(result.range.start),
              fallbackEndMs: RecognitionResultReader.getMillisecondsOf(result.range.end)
            )
          } else {
            emitter.emitHypothesis(text: String(attributed.characters))
          }
        }
      } catch {
        eventHandler.onError(code: .resultsFailed, message: error.localizedDescription)
      }
      onFinished()
    }
  }

  internal func stop() {
    resultsTask?.cancel()
    resultsTask = nil
  }
}
