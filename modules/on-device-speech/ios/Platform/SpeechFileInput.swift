import AVFAudio
import Speech

/** Same contract as SpeechAnalyzerInput, but driven by the platform file API:
 * the analyzer reads the file itself, so a bench can tell a fault in our PCM
 * pipe apart from a limit of the engine. */
@available(iOS 26, *)
internal final class SpeechFileInput: @unchecked Sendable {
  private let analyzer: SpeechAnalyzer
  private var analysisTask: Task<Void, Never>?

  private init(module: any SpeechModule) {
    self.analyzer = SpeechAnalyzer(modules: [module])
  }

  internal static func of(module: any SpeechModule) -> SpeechFileInput {
    return SpeechFileInput(module: module)
  }

  internal func start(file: AVAudioFile, onFailed: @escaping @Sendable (Error) -> Void) {
    analysisTask = Task { [self] in
      do {
        _ = try await analyzer.analyzeSequence(from: file)
        try await analyzer.finalizeAndFinishThroughEndOfInput()
      } catch {
        onFailed(error)
      }
    }
  }

  internal func stop() {
    analysisTask?.cancel()
    analysisTask = nil
  }
}
