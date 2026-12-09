import AVFAudio
import Foundation
import Speech
import XCTest

@testable import OnDeviceSpeech

@available(iOS 26, *)
internal final class SpeechStreamWriterTests: XCTestCase {
  internal func testYieldsOneConvertedBufferPerChunk() async throws {
    let writer = try makeWriter()

    try writer.writer.push(int16BytesOf(sampleCount: 1_600, sample: 16_384))
    writer.writer.finish()

    let received = await collectOf(writer.stream)

    XCTAssertEqual(received.nbInputs, 1)
    XCTAssertEqual(received.nbFrames, 1_600)
  }

  internal func testEndsTheStreamWithoutAnyPush() async throws {
    let writer = try makeWriter()

    writer.writer.finish()

    let received = await collectOf(writer.stream)

    XCTAssertEqual(received.nbInputs, 0)
  }

  internal func testIgnoresAnEmptyChunk() async throws {
    let writer = try makeWriter()

    try writer.writer.push(Data())
    writer.writer.finish()

    let received = await collectOf(writer.stream)

    XCTAssertEqual(received.nbInputs, 0)
  }

  internal func testKeepsThePushedSampleValue() async throws {
    let writer = try makeWriter()

    try writer.writer.push(int16BytesOf(sampleCount: 1_600, sample: Int16.max))
    writer.writer.finish()

    let received = await collectOf(writer.stream)

    XCTAssertEqual(received.peakSample, Int16.max)
  }

  /** The analyzer input format the Speech framework accepts: int16, 16 kHz, mono. */
  private func makeAnalyzerFormat() throws -> AVAudioFormat {
    return try XCTUnwrap(
      AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)
    )
  }

  private func makeWriter() throws -> (writer: SpeechStreamWriter, stream: AsyncStream<AnalyzerInput>) {
    let format = try makeAnalyzerFormat()
    let (stream, target) = AsyncStream.makeStream(of: AnalyzerInput.self)

    return (try SpeechStreamWriter.of(format: format, target: target), stream)
  }

  private func collectOf(_ stream: AsyncStream<AnalyzerInput>) async -> (nbInputs: Int, nbFrames: Int, peakSample: Int16) {
    var nbInputs = 0
    var nbFrames = 0
    var peakSample: Int16 = 0
    for await input in stream {
      nbInputs += 1
      nbFrames += Int(input.buffer.frameLength)
      guard let channel = input.buffer.int16ChannelData?[0] else {
        continue
      }
      for index in 0..<Int(input.buffer.frameLength) {
        peakSample = max(peakSample, channel[index])
      }
    }

    return (nbInputs, nbFrames, peakSample)
  }

  private func int16BytesOf(sampleCount: Int, sample: Int16) -> Data {
    let samples = [Int16](repeating: sample, count: sampleCount)

    return samples.withUnsafeBufferPointer { pointer in Data(buffer: pointer) }
  }
}
