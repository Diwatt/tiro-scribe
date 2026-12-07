import AVFAudio
import Speech

/** The analyzer input channel: it owns the SpeechAnalyzer, the input stream the
 * PCM writer yields into and the analysis task, and exposes the audio format
 * the writer must convert to. */
@available(iOS 26, *)
internal final class SpeechAnalyzerInput: @unchecked Sendable {
  private let analyzer: SpeechAnalyzer
  private let stream: AsyncStream<AnalyzerInput>
  private var analysisTask: Task<Void, Never>?

  internal let format: AVAudioFormat
  internal let target: AsyncStream<AnalyzerInput>.Continuation

  private init(module: any SpeechModule, format: AVAudioFormat) {
    let (createdStream, createdTarget) = AsyncStream.makeStream(of: AnalyzerInput.self)
    self.analyzer = SpeechAnalyzer(modules: [module])
    self.stream = createdStream
    self.format = format
    self.target = createdTarget
  }

  /** @throws {SpeechException} UNSUPPORTED_DEVICE when the engine exposes no
   * compatible audio format. */
  internal static func of(module: any SpeechModule) async throws -> SpeechAnalyzerInput {
    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else {
      throw SpeechException(message: "The on-device engine exposes no compatible audio format", code: .unsupportedDevice)
    }

    return SpeechAnalyzerInput(module: module, format: format)
  }

  internal func start(onFailed: @escaping @Sendable (Error) -> Void) {
    analysisTask = Task { [self] in
      do {
        _ = try await analyzer.analyzeSequence(stream)
        try await analyzer.finalizeAndFinishThroughEndOfInput()
      } catch {
        onFailed(error)
      }
    }
  }

  internal func stop() {
    analysisTask?.cancel()
    analysisTask = nil
    target.finish()
  }
}
