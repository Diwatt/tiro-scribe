import AVFAudio
import Foundation
import Speech

/** Writes the WAV PCM into the analyzer's input stream, converted to its
 * preferred format; the stream finishes when the file is exhausted. */
@available(iOS 26, *)
internal final class SpeechPcmWriter {
  private static let chunkFrames: AVAudioFrameCount = 16_384

  private var writeTask: Task<Void, Never>?

  /** Reads at most one chunk, bounded on what the file still holds: asking
   * for frames past its length raises kAudioFileEndOfFileError. */
  internal func readChunkOf(file: AVAudioFile, at readFramePosition: AVAudioFramePosition) throws -> AVAudioPCMBuffer? {
    guard let chunk = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: Self.chunkFrames) else {
      throw SpeechException(message: "The audio file could not be read", code: .unsupportedFile)
    }
    let nbPendingFrames = file.length - readFramePosition
    let nbFramesToRead = AVAudioFrameCount(min(AVAudioFramePosition(Self.chunkFrames), nbPendingFrames))
    try file.read(into: chunk, frameCount: nbFramesToRead)
    if chunk.frameLength == 0 {
      return nil
    }

    return chunk
  }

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

  private func convertChunkOf(
    _ chunk: AVAudioPCMBuffer,
    with converter: AVAudioConverter,
    into format: AVAudioFormat,
    conversionRatio: Double
  ) throws -> AVAudioPCMBuffer? {
    let capacity = AVAudioFrameCount(Double(chunk.frameLength) * conversionRatio) + 64
    guard let converted = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
      throw SpeechException(message: "The on-device engine exposes no compatible audio format", code: .unsupportedDevice)
    }
    var conversionError: NSError?
    var isSupplied = false
    // a partial output (status .inputRanDry) still carries the frames to feed
    _ = converter.convert(to: converted, error: &conversionError) { _, outStatus in
      if isSupplied {
        outStatus.pointee = .noDataNow

        return nil
      }
      isSupplied = true
      outStatus.pointee = .haveData

      return chunk
    }
    if let conversionError {
      throw conversionError
    }
    guard converted.frameLength > 0 else {
      return nil
    }

    return converted
  }

  /** @throws {SpeechException} UNSUPPORTED_DEVICE when the file and the
   * analyzer share no conversion path. */
  private func createConverterOf(file: AVAudioFile, intoFormat format: AVAudioFormat) throws -> AVAudioConverter {
    guard let converter = AVAudioConverter(from: file.processingFormat, to: format) else {
      throw SpeechException(message: "The on-device engine exposes no compatible audio format", code: .unsupportedDevice)
    }

    return converter
  }

  private func writePcm(
    file: AVAudioFile,
    intoFormat format: AVAudioFormat,
    target: AsyncStream<AnalyzerInput>.Continuation
  ) throws {
    defer { target.finish() }
    let converter = try createConverterOf(file: file, intoFormat: format)
    let conversionRatio = format.sampleRate / file.processingFormat.sampleRate
    let nbTotalFrames = file.length
    var readFramePosition: AVAudioFramePosition = 0
    while readFramePosition < nbTotalFrames {
      guard let chunk = try readChunkOf(file: file, at: readFramePosition) else {
        return
      }
      readFramePosition += AVAudioFramePosition(chunk.frameLength)
      guard let converted = try convertChunkOf(chunk, with: converter, into: format, conversionRatio: conversionRatio) else {
        continue
      }
      target.yield(AnalyzerInput(buffer: converted))
    }
  }
}
