import XCTest
import Foundation
import CryptoKit
@testable import SecureRecorder

/**
 * Unit tests for EncryptionStream (iOS/iPadOS)
 * Tests buffered AES-256-GCM encryption strategy with the v2 envelope format
 * (wrapped data key in the header, software DEK, AAD-bound blocks, flagged
 * empty terminator). Matches Android EncryptionStreamTest structure and behavior.
 */
class EncryptionStreamTests: XCTestCase {

  private let v2HeaderLength = SealedAudioBlock.headerLength + SealedAudioBlock.sizeHeaderLength + (12 + 32 + 16)
  private let terminatorLength = SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.minimumSize

  private var kek: Data!
  private var outputFile: URL!
  private var encryptionStream: EncryptionStream!

  override func setUp() {
    super.setUp()

    kek = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }

    let tempDir = FileManager.default.temporaryDirectory
    outputFile = tempDir.appendingPathComponent("test_encryption_\(UUID().uuidString).dat")

    encryptionStream = EncryptionStream(kek: kek, outputFile: outputFile)
  }

  override func tearDown() {
    encryptionStream?.close()
    encryptionStream = nil

    try? FileManager.default.removeItem(at: outputFile)

    super.tearDown()
  }

  // MARK: - initialize() tests

  func testInitializeThrowsSecureRecorderErrorWhenFileCannotBeCreated() {
    let missingDirectory = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
      .appendingPathComponent("missing_parent.dat")
    let stream = EncryptionStream(kek: kek, outputFile: missingDirectory)

    XCTAssertThrowsError(try stream.initialize()) { error in
      if let recorderError = error as? SecureRecorderError,
         case .initializationFailed(let message) = recorderError {
        XCTAssertTrue(message.contains("Failed to open output file"), "Error should mention the file open failure")
      } else {
        XCTFail("Expected SecureRecorderError.initializationFailed, got \(error)")
      }
    }
  }

  func testInitializeCreatesOutputFileWithTheV2Header() {
    XCTAssertFalse(FileManager.default.fileExists(atPath: outputFile.path), "File should not exist initially")

    encryptionStream = EncryptionStream(kek: kek, outputFile: outputFile)

    try? encryptionStream.initialize()

    XCTAssertTrue(FileManager.default.fileExists(atPath: outputFile.path), "File should be created after initialization")
    do {
      let fileBytes = try Data(contentsOf: outputFile)
      XCTAssertEqual(v2HeaderLength, fileBytes.count, "Header should carry magic, version, uuid and the wrapped data key")
      XCTAssertTrue(fileBytes.prefix(SealedAudioBlock.magic.count).elementsEqual(SealedAudioBlock.magic), "File should start with the v2 magic")
    } catch {
      XCTFail("Failed to read the initialized file: \(error)")
    }
  }

  // MARK: - write() tests

  func testPlaintextByteCountTracksEveryWrittenByteAcrossChunkBoundariesAndClose() throws {
    try encryptionStream.initialize()
    XCTAssertEqual(0, encryptionStream.getPlaintextByteCount())

    try encryptionStream.write(data: Data(repeating: 0x11, count: 700))
    try encryptionStream.write(data: Data(repeating: 0x22, count: 700))
    XCTAssertEqual(1400, encryptionStream.getPlaintextByteCount(), "Bytes still buffered count as written")

    encryptionStream.close()
    XCTAssertEqual(1400, encryptionStream.getPlaintextByteCount())
  }

  func testWriteEncryptsDataCorrectly() throws {
    let plaintext = "Hello, World!".data(using: .utf8)!

    try encryptionStream.initialize()
    try encryptionStream.write(data: plaintext)
    encryptionStream.close()

    let fileBytes = try Data(contentsOf: outputFile)

    // v2 header + the flagged final data block (close seals the buffer as last)
    let expectedSize = v2HeaderLength + blockLength(plaintext.count)
    XCTAssertEqual(expectedSize, fileBytes.count, "File should contain header + flagged data block")
    XCTAssertFalse(fileBytes.contains(plaintext), "File should not contain plaintext")
  }

  func testWriteThrowsWhenNotInitialized() {
    let plaintext = "test".data(using: .utf8)!

    XCTAssertThrowsError(try encryptionStream.write(data: plaintext)) { error in
      if let recorderError = error as? SecureRecorderError,
         case .recordingFailed(let message) = recorderError {
        XCTAssertEqual("Encryption stream not initialized", message)
      } else {
        XCTFail("Expected SecureRecorderError.recordingFailed")
      }
    }
  }

  // MARK: - flush / close before initialization

  func testFlushBeforeInitializationIsANoOpAndDoesNotCreateTheFile() throws {
    try encryptionStream.flush()

    XCTAssertFalse(FileManager.default.fileExists(atPath: outputFile.path), "File should not exist after an early flush")
  }

  func testCloseBeforeInitializationIsANoOpAndDoesNotCreateTheFile() {
    encryptionStream.close()

    XCTAssertFalse(FileManager.default.fileExists(atPath: outputFile.path), "File should not exist after an early close")
  }

  // MARK: - Integration tests

  func testEncryptedDataCanBeDecryptedSuccessfully() throws {
    let plaintext = "This is a secret message!".data(using: .utf8)!

    try encryptionStream.initialize()
    try encryptionStream.write(data: plaintext)
    encryptionStream.close()

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: outputFile)
    let dataChunk = try manager.readNext()
    let after = try manager.readNext()

    XCTAssertNotNil(dataChunk)
    XCTAssertEqual(plaintext, dataChunk?.data, "Decrypted data should match original plaintext")
    XCTAssertTrue(dataChunk?.isLast ?? false, "close() flags the final data block")
    XCTAssertNil(after, "The reader is exhausted after the flagged block")
    XCTAssertEqual(RecoveryStatus.clean, manager.recoveryStatus(), "A file closed normally reads back clean")
  }

  func testMultipleWritesCreateMultipleSealedBlocks() throws {
    let chunkSize = 16 * 1024
    let chunk1 = Data(repeating: 1, count: chunkSize)
    let chunk2 = Data(repeating: 2, count: chunkSize)
    let chunk3 = Data(repeating: 3, count: chunkSize)

    try encryptionStream.initialize()
    try encryptionStream.write(data: chunk1)
    try encryptionStream.write(data: chunk2)
    try encryptionStream.write(data: chunk3)
    encryptionStream.close()

    let fileBytes = try Data(contentsOf: outputFile)
    let expectedSize = v2HeaderLength + blockLength(chunk1.count) + blockLength(chunk2.count) + blockLength(chunk3.count) + terminatorLength
    XCTAssertEqual(expectedSize, fileBytes.count, "File should contain header + three sealed blocks + terminator")

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: outputFile)
    var decryptedChunks: [Data] = []
    while let chunk = try manager.readNext() {
      if !chunk.data.isEmpty {
        decryptedChunks.append(chunk.data)
      }
    }

    XCTAssertEqual(3, decryptedChunks.count)
    XCTAssertEqual(chunk1, decryptedChunks[0])
    XCTAssertEqual(chunk2, decryptedChunks[1])
    XCTAssertEqual(chunk3, decryptedChunks[2])
  }

  func testCloseOnAChunkBoundaryWritesTheEmptyFlaggedTerminator() throws {
    let chunkSize = 16 * 1024
    let chunk = Data(repeating: 9, count: chunkSize)

    try encryptionStream.initialize()
    try encryptionStream.write(data: chunk)
    encryptionStream.close()

    let fileBytes = try Data(contentsOf: outputFile)
    let expectedSize = v2HeaderLength + blockLength(chunkSize) + terminatorLength
    XCTAssertEqual(expectedSize, fileBytes.count, "An audio stream ending exactly on a block boundary still carries the empty flagged terminator")

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: outputFile)
    let dataChunk = try manager.readNext()
    XCTAssertEqual(chunk, dataChunk?.data)
    XCTAssertFalse(dataChunk?.isLast ?? true)
    let terminator = try manager.readNext()
    XCTAssertTrue(terminator?.isLast ?? false)
    XCTAssertEqual(0, terminator?.data.count)
    XCTAssertEqual(RecoveryStatus.clean, manager.recoveryStatus())
  }

  func testCloseCanBeCalledMultipleTimesSafely() throws {
    try encryptionStream.initialize()
    try encryptionStream.write(data: "test".data(using: .utf8)!)

    encryptionStream.close()
    encryptionStream.close()
    encryptionStream.close()

    // One flagged data block only, never duplicated by extra closes
    let expectedSize = v2HeaderLength + blockLength(4)
    let fileSize = try FileManager.default.attributesOfItem(atPath: outputFile.path)[.size] as? Int
    XCTAssertEqual(expectedSize, fileSize)
  }

  func testEachChunkHasUniqueNonce() throws {
    let chunkSize = 16 * 1024
    let chunk1 = Data(repeating: 1, count: chunkSize)
    let chunk2 = Data(repeating: 2, count: chunkSize)

    try encryptionStream.initialize()
    try encryptionStream.write(data: chunk1)
    try encryptionStream.write(data: chunk2)
    encryptionStream.close()

    let fileBytes = try Data(contentsOf: outputFile)

    let firstBlockOffset = v2HeaderLength
    let nonce1 = fileBytes.subdata(in: (firstBlockOffset + SealedAudioBlock.sizeHeaderLength)..<(firstBlockOffset + SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.nonceLength))
    let secondBlockOffset = firstBlockOffset + blockLength(chunk1.count)
    let nonce2 = fileBytes.subdata(in: (secondBlockOffset + SealedAudioBlock.sizeHeaderLength)..<(secondBlockOffset + SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.nonceLength))

    XCTAssertNotEqual(nonce1, nonce2, "Each flushed chunk should have a unique nonce")
  }

  // MARK: - flush() tests

  func testFlushWritesBufferedDataToDisk() throws {
    let smallChunk = Data(repeating: 7, count: 1024) // 1KB, well below 16KB threshold

    try encryptionStream.initialize()
    try encryptionStream.write(data: smallChunk)

    // Below threshold: only the v2 header is on disk
    let fileSizeBefore = try FileManager.default.attributesOfItem(atPath: outputFile.path)[.size] as? Int
    XCTAssertEqual(v2HeaderLength, fileSizeBefore, "Only the v2 header should be present before flushing threshold")

    try encryptionStream.flush()

    let fileBytes = try Data(contentsOf: outputFile)
    XCTAssertEqual(v2HeaderLength + blockLength(smallChunk.count), fileBytes.count, "Header + one unflagged data block after flush")
  }

  func testFlushCanBeCalledMultipleTimesSafely() throws {
    let smallChunk = Data(repeating: 7, count: 1024)

    try encryptionStream.initialize()
    try encryptionStream.write(data: smallChunk)
    try encryptionStream.flush()
    try encryptionStream.flush()
    try encryptionStream.flush()

    let fileBytes = try Data(contentsOf: outputFile)
    let expectedSize = v2HeaderLength + blockLength(smallChunk.count)
    XCTAssertEqual(expectedSize, fileBytes.count, "Repeated flushes must not duplicate the block")
  }

  func testDataIsOnlyWrittenAfterThresholdOrClose() throws {
    let smallChunk = Data(repeating: 7, count: 1024) // 1KB, well below 16KB threshold

    try encryptionStream.initialize()
    try encryptionStream.write(data: smallChunk)

    // Below threshold: only the v2 header is on disk
    let fileSize = try FileManager.default.attributesOfItem(atPath: outputFile.path)[.size] as? Int
    XCTAssertEqual(v2HeaderLength, fileSize, "Only the v2 header should be present before close")

    encryptionStream.close()
    let fileBytes = try Data(contentsOf: outputFile)
    XCTAssertGreaterThan(fileBytes.count, v2HeaderLength, "File should contain the data block and terminator after close")
  }

  func testPauseAndResumePreserveTheFullAudio() throws {
    let firstHalf = Data(repeating: 3, count: 8 * 1024)
    let secondHalf = Data(repeating: 4, count: 8 * 1024)

    try encryptionStream.initialize()
    try encryptionStream.write(data: firstHalf)
    try encryptionStream.flush() // pause: unflagged block

    try encryptionStream.write(data: secondHalf)
    encryptionStream.close() // resume then stop

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: outputFile)
    var pulled: [Data] = []
    while let chunk = try manager.readNext() {
      if !chunk.data.isEmpty {
        pulled.append(chunk.data)
      }
    }

    XCTAssertEqual(2, pulled.count, "Pause flush + close flush give two data blocks")
    XCTAssertEqual(firstHalf, pulled[0])
    XCTAssertEqual(secondHalf, pulled[1])
    XCTAssertEqual(RecoveryStatus.clean, manager.recoveryStatus())
  }

  // MARK: - Helpers

  private func blockLength(_ plaintextSize: Int) -> Int {
    return SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.nonceLength + plaintextSize + SealedAudioBlock.tagLength
  }
}
