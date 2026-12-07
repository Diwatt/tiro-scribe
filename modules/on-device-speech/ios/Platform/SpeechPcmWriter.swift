import AVFAudio
import Foundation
import Speech

/** Writes the WAV PCM into the analyzer's input stream, converted to its
 * preferred format; the stream finishes when the file is exhausted. */
@available(iOS 26, *)
internal final class SpeechPcmWriter {
  private static let chunkFrames: AVAudioFrameCount = 16_384

  private var writeTask: Task<Void, Never>?

  internal func start(
    file: AVAudioFile,
    format: AVAudioFormat,
    target: AsyncStream<AnalyzerInput>.Continuation,
    onFailed: @escaping @Sendable (Error) -> Void
  ) {
    writeTask = Task { [self] in
      do {
        try writePcm(file: file, intoFormat: format, target: target)
      } catch {
        onFailed(error)
      }
    }
  }

  internal func stop() {
    writeTask?.cancel()
    writeTask = nil
  }

  private func writePcm(
    file: AVAudioFile,
    intoFormat format: AVAudioFormat,
    target: AsyncStream<AnalyzerInput>.Continuation
  ) throws {
    guard let converter = AVAudioConverter(from: file.processingFormat, to: format) else {
      throw SpeechException(message: "The on-device engine exposes no compatible audio format", code: .unsupportedDevice)
    }
    let ratio = format.sampleRate / file.processingFormat.sampleRate
    defer { target.finish() }
    while true {
      guard let chunk = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: Self.chunkFrames) else {
        throw SpeechException(message: "The audio file could not be read", code: .unsupportedFile)
      }
      try file.read(into: chunk)
      if chunk.frameLength == 0 {
        return
      }
      let capacity = AVAudioFrameCount(Double(chunk.frameLength) * ratio) + 64
      guard let converted = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
        throw SpeechException(message: "The on-device engine exposes no compatible audio format", code: .unsupportedDevice)
      }
      var conversionError: NSError?
      var supplied = false
      let status = converter.convert(to: converted, error: &conversionError) { _, outStatus in
        if supplied {
          outStatus.pointee = .noDataNow

          return nil
        }
        supplied = true
        outStatus.pointee = .haveData

        return chunk
      }
      if let conversionError {
        throw conversionError
      }
      if status == .haveData && converted.frameLength > 0 {
        target.yield(AnalyzerInput(buffer: converted))
      }
    }
  }
}
