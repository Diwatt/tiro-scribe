import AVFAudio
import Foundation
import Speech
import XCTest

@testable import OnDeviceSpeech

@available(iOS 26, *)
internal final class SpeechPcmWriterTests: XCTestCase {
  internal func testReadsAWholeShortFileThenStops() throws {
    let file = try makeReadableFileOf(frameCount: 1_000)
    let writer = SpeechPcmWriter()

    let chunk = try writer.readChunkOf(file: file, at: 0)
    let beyondLastFrame = try writer.readChunkOf(file: file, at: 1_000)

    XCTAssertEqual(chunk?.frameLength, 1_000)
    XCTAssertNil(beyondLastFrame)
  }

  internal func testReadsEveryFrameOfALongFile() throws {
    let file = try makeReadableFileOf(frameCount: 40_000)
    let writer = SpeechPcmWriter()
    var readFramePosition: AVAudioFramePosition = 0

    while let chunk = try writer.readChunkOf(file: file, at: readFramePosition) {
      readFramePosition += AVAudioFramePosition(chunk.frameLength)
    }

    XCTAssertEqual(readFramePosition, 40_000)
  }

  internal func testFeedsAShortFileWithoutFailure() async throws {
    let file = try makeReadableFileOf(frameCount: 1_000)
    let format = try XCTUnwrap(AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true))
    let (stream, target) = AsyncStream.makeStream(of: AnalyzerInput.self)
    let failure = RecordingSpeechPcmWriterFailure()

    SpeechPcmWriter().start(file: file, format: format, target: target) { error in failure.record(error) }

    var nbEmittedFrames: AVAudioFramePosition = 0
    for await input in stream {
      nbEmittedFrames += AVAudioFramePosition(input.buffer.frameLength)
    }

    XCTAssertNil(failure.recordedError)
    XCTAssertGreaterThan(nbEmittedFrames, 0)
  }

  private func makeReadableFileOf(frameCount: AVAudioFrameCount) throws -> AVAudioFile {
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("speech-pcm-writer-\(UUID().uuidString).wav")
    addTeardownBlock { try? FileManager.default.removeItem(at: url) }
    try writeSilentFileOf(frameCount: frameCount, at: url)

    return try AVAudioFile(forReading: url)
  }

  private func writeSilentFileOf(frameCount: AVAudioFrameCount, at url: URL) throws {
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: 16_000.0,
      AVNumberOfChannelsKey: 1,
      AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false
    ]
    let outputFile = try AVAudioFile(forWriting: url, settings: settings)
    guard let buffer = AVAudioPCMBuffer(pcmFormat: outputFile.processingFormat, frameCapacity: frameCount) else {
      throw SpeechException(message: "The test fixture could not allocate its buffer", code: .unsupportedFile)
    }
    buffer.frameLength = frameCount
    try outputFile.write(from: buffer)
  }
}

private final class RecordingSpeechPcmWriterFailure: @unchecked Sendable {
  private let lock = NSLock()
  private var error: Error?

  internal var recordedError: Error? {
    lock.lock()
    defer { lock.unlock() }

    return error
  }

  internal func record(_ error: Error) {
    lock.lock()
    defer { lock.unlock() }
    self.error = error
  }
}
