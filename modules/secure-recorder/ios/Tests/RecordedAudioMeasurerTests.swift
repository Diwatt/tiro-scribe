import XCTest
import Foundation
@testable import SecureRecorder

/**
 * Unit tests for RecordedAudioMeasurer: a crashed recording (no final block,
 * a frame cut short) reports the audio that reached the disk, a file with
 * nothing past the header reports zero and an aberrant frame size ends the
 * walk cleanly (isomorphic with Android RecordedAudioMeasurerTest).
 */
final class RecordedAudioMeasurerTests: XCTestCase {

  private var kek: Data!
  private var outputFile: URL!

  override func setUpWithError() throws {
    try super.setUpWithError()

    kek = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
    outputFile = FileManager.default.temporaryDirectory.appendingPathComponent("test_measurer_\(UUID().uuidString).dat")
  }

  override func tearDown() {
    try? FileManager.default.removeItem(at: outputFile)
    kek = nil
    outputFile = nil

    super.tearDown()
  }

  func testAFileWithoutTheFinalBlockReportsThePlaintextItCarries() throws {
    try writeRecording(plaintextChunkSizes: [SealedAudioBlock.maxPlaintextLength, 2816], terminate: false)

    let reader = try FileHandle(forReadingFrom: outputFile)
    defer {
      try? reader.close()
    }

    XCTAssertEqual(600, RecordedAudioMeasurer.measureDurationMs(of: reader, bytesPerSecond: 32_000))
  }

  func testAFrameTheFileCannotHoldWholeIsIgnoredAndTheWalkStopsCleanly() throws {
    try writeRecording(plaintextChunkSizes: [SealedAudioBlock.maxPlaintextLength, 2816], terminate: false)
    try appendFrame(declaredSize: 100, payloadBytes: 10)

    let reader = try FileHandle(forReadingFrom: outputFile)
    defer {
      try? reader.close()
    }

    XCTAssertEqual(600, RecordedAudioMeasurer.measureDurationMs(of: reader, bytesPerSecond: 32_000))
  }

  func testAFileWithNothingPastTheHeaderReportsZero() throws {
    try writeRecording(plaintextChunkSizes: [], terminate: false)

    let reader = try FileHandle(forReadingFrom: outputFile)
    defer {
      try? reader.close()
    }

    XCTAssertEqual(0, RecordedAudioMeasurer.measureDurationMs(of: reader, bytesPerSecond: 32_000))
  }

  func testAnAberrantFrameSizeEndsTheWalkBeforeItCountsTheTail() throws {
    try writeRecording(plaintextChunkSizes: [SealedAudioBlock.maxPlaintextLength, 2816], terminate: false)
    try appendFrame(declaredSize: SealedAudioBlock.maxFrameSize + 1, payloadBytes: SealedAudioBlock.maxFrameSize + 1)

    let reader = try FileHandle(forReadingFrom: outputFile)
    defer {
      try? reader.close()
    }

    XCTAssertEqual(600, RecordedAudioMeasurer.measureDurationMs(of: reader, bytesPerSecond: 32_000))
  }

  // MARK: - Helpers

  /// Writes a recording of whole plaintext chunks; terminate=false leaves the
  /// file without the final empty block, exactly like a crashed session.
  private func writeRecording(plaintextChunkSizes: [Int], terminate: Bool) throws {
    let encryptionStream = EncryptionStream(kek: kek, outputFile: outputFile)
    try encryptionStream.initialize()
    for chunkSize in plaintextChunkSizes {
      try encryptionStream.write(data: Data((0..<chunkSize).map { index in UInt8(index % 251) }))
    }
    if terminate {
      encryptionStream.close()
    } else {
      try encryptionStream.flush()
    }
  }

  /// Appends one raw frame header declaring the given size, followed by fewer bytes than declared when the payload is short.
  private func appendFrame(declaredSize: Int, payloadBytes: Int) throws {
    let writer = try FileHandle(forUpdating: outputFile)
    defer {
      try? writer.close()
    }
    writer.seekToEndOfFile()
    var sizeBytes = [UInt8](repeating: 0, count: 4)
    sizeBytes[0] = UInt8((declaredSize >> 24) & 0xFF)
    sizeBytes[1] = UInt8((declaredSize >> 16) & 0xFF)
    sizeBytes[2] = UInt8((declaredSize >> 8) & 0xFF)
    sizeBytes[3] = UInt8(declaredSize & 0xFF)
    writer.write(Data(sizeBytes))
    writer.write(Data(count: payloadBytes))
  }
}
