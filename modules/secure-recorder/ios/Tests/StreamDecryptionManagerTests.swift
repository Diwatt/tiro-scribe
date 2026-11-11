import XCTest
import CryptoKit
@testable import SecureRecorder

/**
 * Tests for StreamDecryptionManager (v2 envelope format)
 *
 * Covers the pull cursor, the wrapped data key header, AAD-enforced block
 * integrity (reorder/tamper), and the recovery modes: torn tail ignored,
 * crash at a block boundary reported as interrupted, clean end reported clean.
 *
 * ISOMORPHIC: These tests mirror the Android StreamDecryptionManagerTest
 * to ensure identical behavior across platforms.
 */
class StreamDecryptionManagerTests: XCTestCase {

  var tempDir: URL!
  var kek: Data!

  override func setUp() {
    super.setUp()

    tempDir = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString, isDirectory: true)
    try? FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)

    kek = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
  }

  override func tearDown() {
    try? FileManager.default.removeItem(at: tempDir)
    super.tearDown()
  }

  // MARK: - Test: Decrypt Single Chunk

  func testDecryptSingleChunk() throws {
    let testData = "Hello, World!".data(using: .utf8)!
    let encryptedFile = tempDir.appendingPathComponent("single_chunk.dat")
    try writeV2File(encryptedFile, chunks: [testData])

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)
    let dataChunk = try manager.readNext()
    let terminator = try manager.readNext()

    XCTAssertNotNil(dataChunk)
    XCTAssertEqual(testData, dataChunk?.data, "Decrypted data should match original")
    XCTAssertFalse(dataChunk?.isLast ?? true, "The terminator follows the data block")
    XCTAssertNotNil(terminator)
    XCTAssertTrue(terminator?.isLast ?? false)
    XCTAssertEqual(0, terminator?.data.count)
    XCTAssertEqual(RecoveryStatus.clean, manager.recoveryStatus())
  }

  // MARK: - Test: Decrypt Multiple Chunks

  func testDecryptMultipleChunks() throws {
    let chunks = ["Chunk 1", "Chunk 2", "Chunk 3"]
    let encryptedFile = tempDir.appendingPathComponent("multiple_chunks.dat")
    try writeV2File(encryptedFile, chunks: chunks.map { $0.data(using: .utf8)! })

    let decryptedChunks = try pullAll(StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile))

    XCTAssertEqual(4, decryptedChunks.count, "Three data blocks + the empty flagged terminator")
    XCTAssertEqual("Chunk 1", String(data: decryptedChunks[0].data, encoding: .utf8))
    XCTAssertEqual("Chunk 2", String(data: decryptedChunks[1].data, encoding: .utf8))
    XCTAssertEqual("Chunk 3", String(data: decryptedChunks[2].data, encoding: .utf8))
    XCTAssertFalse(decryptedChunks[0].isLast)
    XCTAssertFalse(decryptedChunks[1].isLast)
    XCTAssertFalse(decryptedChunks[2].isLast)
    XCTAssertTrue(decryptedChunks[3].isLast, "The empty terminator is the flagged chunk")
    XCTAssertEqual(RecoveryStatus.clean, try managerRecoveryStatus(for: encryptedFile))
  }

  // MARK: - Test: Unsupported Format Fails Explicitly

  func testUnsupportedFormatFailsExplicitly() throws {
    let encryptedFile = tempDir.appendingPathComponent("legacy_or_garbage.dat")
    try "this is not a v2 audio file at all...".data(using: .utf8)!.write(to: encryptedFile)

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)

    XCTAssertThrowsError(try manager.readNext()) { error in
      if let recorderError = error as? SecureRecorderError,
         case .stopFailed(let message) = recorderError {
        XCTAssertEqual("Unsupported encrypted audio format (missing v2 header)", message)
      } else {
        XCTFail("Expected SecureRecorderError.stopFailed, got \(error)")
      }
    }
  }

  // MARK: - Test: Wrong KEK Fails On Wrapped Data Key

  func testWrongKekFailsOnWrappedDataKey() throws {
    let testData = "Secret message".data(using: .utf8)!
    let encryptedFile = tempDir.appendingPathComponent("wrong_key.dat")
    try writeV2File(encryptedFile, chunks: [testData])

    let wrongKek = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }
    let manager = StreamDecryptionManager(kek: wrongKek, encryptedFile: encryptedFile)

    XCTAssertThrowsError(try manager.readNext()) { error in
      XCTAssertTrue(error is CryptoKitError || error is SecureRecorderError, "Expected an authentication failure")
    }
  }

  // MARK: - Test: Tampered Block Fails Authentication

  func testTamperedBlockFailsAuthentication() throws {
    let encryptedFile = tempDir.appendingPathComponent("tampered.dat")
    try writeV2File(encryptedFile, chunks: ["Chunk 1".data(using: .utf8)!, "Chunk 2".data(using: .utf8)!])

    var fileBytes = try Data(contentsOf: encryptedFile)
    let lastIndex = fileBytes.count - 4
    fileBytes[lastIndex] ^= 0x01
    try fileBytes.write(to: encryptedFile)

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)

    XCTAssertThrowsError(try pullAll(manager), "Expected authentication failure on the tampered block")
  }

  // MARK: - Test: Reordered Blocks Fail Authentication

  func testReorderedBlocksFailAuthentication() throws {
    let encryptedFile = tempDir.appendingPathComponent("reordered.dat")
    try writeV2File(encryptedFile, chunks: ["Chunk 1".data(using: .utf8)!, "Chunk 2".data(using: .utf8)!])

    let headerLength = v2HeaderLength
    let block1Length = SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.nonceLength + "Chunk 1".count + SealedAudioBlock.tagLength
    let terminatorLength = SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.minimumSize

    let fileBytes = try Data(contentsOf: encryptedFile)
    let header = fileBytes.subdata(in: 0..<headerLength)
    let block1 = fileBytes.subdata(in: headerLength..<(headerLength + block1Length))
    let block2 = fileBytes.subdata(in: (headerLength + block1Length)..<(fileBytes.count - terminatorLength))
    let terminator = fileBytes.subdata(in: (fileBytes.count - terminatorLength)..<fileBytes.count)

    try (header + block2 + block1 + terminator).write(to: encryptedFile)

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)

    XCTAssertThrowsError(try manager.readNext(), "Expected authentication failure on the reordered first block")
  }

  // MARK: - Test: Crash Mid Block Ignores Torn Tail And Reports Interrupted

  func testCrashMidBlockIgnoresTornTailAndReportsInterrupted() throws {
    let chunks = ["Chunk 1".data(using: .utf8)!, "Chunk 2".data(using: .utf8)!]
    let encryptedFile = tempDir.appendingPathComponent("torn_tail.dat")
    try writeV2File(encryptedFile, chunks: chunks)

    // Simulate a crash in the middle of writing the second data block:
    // v2 header (85) + first framed block (39) + partial second block header (4) + 10 bytes
    let full = try Data(contentsOf: encryptedFile)
    let torn = full.subdata(in: 0..<(85 + 39 + 4 + 10))
    try torn.write(to: encryptedFile)

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)
    var pulled: [Data] = []
    while let chunk = try manager.readNext() {
      if !chunk.data.isEmpty {
        pulled.append(chunk.data)
      }
    }

    XCTAssertEqual(1, pulled.count, "Only the intact blocks are recovered")
    XCTAssertEqual(chunks[0], pulled[0])
    XCTAssertEqual(RecoveryStatus.interrupted, manager.recoveryStatus(), "A torn tail means the session was interrupted")
  }

  // MARK: - Test: Crash At Block Boundary Reports Interrupted And Keeps Audio

  func testCrashAtBlockBoundaryReportsInterruptedAndKeepsAudio() throws {
    let chunks = ["Chunk 1".data(using: .utf8)!, "Chunk 2".data(using: .utf8)!]
    let encryptedFile = tempDir.appendingPathComponent("boundary_crash.dat")
    try writeV2File(encryptedFile, chunks: chunks)

    // Simulate a crash after the last data block was written, before close()
    // wrote the empty flagged terminator
    let terminatorLength = SealedAudioBlock.sizeHeaderLength + SealedAudioBlock.minimumSize
    let full = try Data(contentsOf: encryptedFile)
    let withoutTerminator = full.subdata(in: 0..<(full.count - terminatorLength))
    try withoutTerminator.write(to: encryptedFile)

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)
    var pulled: [Data] = []
    while let chunk = try manager.readNext() {
      if !chunk.data.isEmpty {
        pulled.append(chunk.data)
      }
    }

    XCTAssertEqual(2, pulled.count, "All written audio blocks are recovered")
    XCTAssertEqual(chunks[0], pulled[0])
    XCTAssertEqual(chunks[1], pulled[1])
    XCTAssertEqual(RecoveryStatus.interrupted, manager.recoveryStatus(), "A file without its terminator was interrupted, not corrupted")
  }

  // MARK: - Test: Read Next Returns Blocks In Order Until Exhausted

  func testReadNextReturnsBlocksInOrderUntilExhausted() throws {
    let chunks = ["Chunk 1", "Chunk 2", "Chunk 3"]
    let encryptedFile = tempDir.appendingPathComponent("pull_multiple.dat")
    try writeV2File(encryptedFile, chunks: chunks.map { $0.data(using: .utf8)! })

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)
    let first = try manager.readNext()
    let second = try manager.readNext()
    let third = try manager.readNext()
    let fourth = try manager.readNext()
    let fifth = try manager.readNext()

    XCTAssertEqual("Chunk 1", String(data: first?.data ?? Data(), encoding: .utf8))
    XCTAssertEqual("Chunk 2", String(data: second?.data ?? Data(), encoding: .utf8))
    XCTAssertEqual("Chunk 3", String(data: third?.data ?? Data(), encoding: .utf8))
    XCTAssertTrue(fourth?.isLast ?? false, "The empty terminator is the flagged chunk")
    XCTAssertEqual(0, fourth?.data.count)
    XCTAssertNil(fifth)
  }

  // MARK: - Test: Close Releases The Stream Early

  func testCloseReleasesTheStreamEarly() throws {
    let chunks = ["Chunk 1", "Chunk 2"]
    let encryptedFile = tempDir.appendingPathComponent("pull_closed.dat")
    try writeV2File(encryptedFile, chunks: chunks.map { $0.data(using: .utf8)! })

    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)
    let first = try manager.readNext()
    manager.close()
    let afterClose = try manager.readNext()

    XCTAssertNotNil(first)
    XCTAssertNil(afterClose)
  }

  // MARK: - Helpers

  private var v2HeaderLength: Int {
    return SealedAudioBlock.headerLength + SealedAudioBlock.sizeHeaderLength + (12 + 32 + 16)
  }

  private func pullAll(_ manager: StreamDecryptionManager) throws -> [DecryptedChunk] {
    var chunks: [DecryptedChunk] = []
    while let chunk = try manager.readNext() {
      chunks.append(chunk)
    }

    return chunks
  }

  /** Re-opens a manager on the file to read back its recovery status. */
  private func managerRecoveryStatus(for encryptedFile: URL) throws -> RecoveryStatus {
    let manager = StreamDecryptionManager(kek: kek, encryptedFile: encryptedFile)
    while let _ = try manager.readNext() {}

    return manager.recoveryStatus()
  }

  /** Writes a v2 file through the real EncryptionStream with the given KEK, one block per chunk. */
  private func writeV2File(_ target: URL, chunks: [Data]) throws {
    let stream = EncryptionStream(kek: kek, outputFile: target)
    try stream.initialize()
    for chunk in chunks {
      try stream.write(data: chunk)
      try stream.flush()
    }
    stream.close()
  }
}
