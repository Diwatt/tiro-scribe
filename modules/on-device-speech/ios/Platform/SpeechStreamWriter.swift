import AVFAudio
import Foundation
import Speech

/** Converts the PCM the caller pushes chunk by chunk (16 kHz mono int16, the
 * live absorber's format) into the analyzer's preferred format and yields it;
 * finish() closes the analyzer input so the platform finalizes the run. */
@available(iOS 26, *)
internal final class SpeechStreamWriter: @unchecked Sendable {
  internal static let bytesPerSample = 2
  internal static let sampleRateHz: Double = 16_000

  private let converter: AVAudioConverter
  private let format: AVAudioFormat
  private let sourceFormat: AVAudioFormat
  private let target: AsyncStream<AnalyzerInput>.Continuation

  private init(
    sourceFormat: AVAudioFormat,
    converter: AVAudioConverter,
    format: AVAudioFormat,
    target: AsyncStream<AnalyzerInput>.Continuation
  ) {
    self.sourceFormat = sourceFormat
    self.converter = converter
    self.format = format
    self.target = target
  }

  /** @throws {SpeechException} UNSUPPORTED_DEVICE when the analyzer exposes no
   * conversion path from the live absorber's format. */
  internal static func of(
    format: AVAudioFormat,
    target: AsyncStream<AnalyzerInput>.Continuation
  ) throws -> SpeechStreamWriter {
    guard
      let sourceFormat = AVAudioFormat(
        commonFormat: .pcmFormatInt16,
        sampleRate: sampleRateHz,
        channels: 1,
        interleaved: true
      ),
      let converter = AVAudioConverter(from: sourceFormat, to: format)
    else {
      throw SpeechException(
        message: "The on-device engine accepts no 16 kHz mono int16 stream",
        code: .unsupportedDevice
      )
    }

    return SpeechStreamWriter(sourceFormat: sourceFormat, converter: converter, format: format, target: target)
  }

  /** @throws {SpeechException} FEED_FAILED when the converter refuses a chunk. */
  internal func push(_ bytes: Data) throws {
    guard !bytes.isEmpty else {
      return
    }
    let nbFrames = AVAudioFrameCount(bytes.count / SpeechStreamWriter.bytesPerSample)
    guard
      nbFrames > 0,
      let source = AVAudioPCMBuffer(pcmFormat: sourceFormat, frameCapacity: nbFrames),
      let destination = source.int16ChannelData?[0]
    else {
      throw SpeechException(message: "The PCM chunk could not be buffered", code: .feedFailed)
    }
    source.frameLength = nbFrames
    bytes.copyBytes(to: UnsafeMutableRawBufferPointer(start: destination, count: bytes.count))
    guard let converted = try convert(source) else {
      return
    }
    target.yield(AnalyzerInput(buffer: converted))
  }

  internal func finish() {
    target.finish()
  }

  private func convert(_ source: AVAudioPCMBuffer) throws -> AVAudioPCMBuffer? {
    let conversionRatio = format.sampleRate / sourceFormat.sampleRate
    let capacity = AVAudioFrameCount(Double(source.frameLength) * conversionRatio) + 64
    guard let converted = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
      return nil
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

      return source
    }
    if let conversionError {
      throw SpeechException(
        message: "The PCM chunk could not be converted: \(conversionError.localizedDescription)",
        code: .feedFailed
      )
    }
    guard converted.frameLength > 0 else {
      return nil
    }

    return converted
  }
}
