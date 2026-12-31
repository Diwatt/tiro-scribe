import XCTest
import CryptoKit
@testable import SecureRecorder

/**
 * Cross-platform reference tests for the TSV2 wire format: the same fixture
 * files, test KEK and expected plaintext are read identically by iOS and
 * Android. The fixtures live in modules/secure-recorder/fixtures.
 *
 * ISOMORPHIC: These tests mirror the Android Tsv2FixtureTest.
 */
class Tsv2FixtureTests: XCTestCase {

  private static let kekHex = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
  private static let uuidHex = "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf"
  private static let plaintext0 = "tsv2 fixture block 0"
  private static let plaintext1 = "tsv2 fixture block 1"
  private static let expectedHeaderAadHex = "5453563202a0a1a2a3a4a5a6a7a8a9aaabacadaeaf"
  private static let expectedBlockAadHex = "a0a1a2a3a4a5a6a7a8a9aaabacadaeaf0000000201"

  // MARK: - Test: The Valid Reference File Decrypts Identically

  func testValidReferenceFileDecryptsIdentically() throws {
    let manager = StreamDecryptionManager(kek: kek, encryptedFile: fixtureURL("valid.dat"))
    let chunks = try pullAll(manager)

    XCTAssertEqual(3, chunks.count, "Two data blocks plus the empty flagged terminator")
    XCTAssertEqual(Data(Self.plaintext0.utf8), chunks[0].data)
    XCTAssertEqual(Data(Self.plaintext1.utf8), chunks[1].data)
    XCTAssertEqual(Data(), chunks[2].data)
    XCTAssertFalse(chunks[0].isLast)
    XCTAssertFalse(chunks[1].isLast)
    XCTAssertTrue(chunks[2].isLast, "The empty terminator is the flagged chunk")
    XCTAssertEqual(RecoveryStatus.clean, manager.recoveryStatus())
    XCTAssertNil(try manager.readNext())
  }

  // MARK: - Test: Reordered Reference Blocks Fail Authentication

  func testReorderedReferenceBlocksFailAuthentication() throws {
    let manager = StreamDecryptionManager(kek: kek, encryptedFile: fixtureURL("reordered.dat"))

    XCTAssertThrowsError(try manager.readNext()) { error in
      XCTAssertTrue(error is CryptoKitError || error is SecureRecorderError, "Expected an authentication failure")
    }
  }

  // MARK: - Test: Truncated Reference File Reports Interrupted And Keeps Intact Blocks

  func testTruncatedReferenceFileReportsInterruptedAndKeepsIntactBlocks() throws {
    let manager = StreamDecryptionManager(kek: kek, encryptedFile: fixtureURL("truncated.dat"))
    let chunks = try pullAll(manager)

    XCTAssertEqual(1, chunks.count, "Only the intact first block is recovered")
    XCTAssertEqual(Data(Self.plaintext0.utf8), chunks[0].data)
    XCTAssertFalse(chunks[0].isLast)
    XCTAssertEqual(RecoveryStatus.interrupted, manager.recoveryStatus())
  }

  // MARK: - Test: Tampered Reference File Fails Authentication

  func testTamperedReferenceFileFailsAuthentication() throws {
    let manager = StreamDecryptionManager(kek: kek, encryptedFile: fixtureURL("tampered.dat"))

    XCTAssertThrowsError(try pullAll(manager)) { error in
      XCTAssertTrue(error is CryptoKitError || error is SecureRecorderError, "Expected an authentication failure")
    }
  }

  // MARK: - Test: Missing Last Block Reference File Reports Interrupted

  func testMissingLastBlockReferenceFileReportsInterrupted() throws {
    let manager = StreamDecryptionManager(kek: kek, encryptedFile: fixtureURL("missing-last-block.dat"))
    let chunks = try pullAll(manager)

    XCTAssertEqual(2, chunks.count, "Both written audio blocks are recovered")
    XCTAssertEqual(Data(Self.plaintext0.utf8), chunks[0].data)
    XCTAssertEqual(Data(Self.plaintext1.utf8), chunks[1].data)
    XCTAssertFalse(chunks[0].isLast)
    XCTAssertFalse(chunks[1].isLast, "Without the flagged terminator, the last block stays unflagged")
    XCTAssertEqual(RecoveryStatus.interrupted, manager.recoveryStatus())
  }

  // MARK: - Test: The Reference AAD Layout Is Stable

  func testReferenceAadLayoutIsStable() {
    let uuid = Self.data(fromHex: Self.uuidHex)

    XCTAssertEqual(Self.expectedHeaderAadHex, Self.hex(from: SealedAudioBlock.headerAad(uuid: uuid)))
    XCTAssertEqual(Self.expectedBlockAadHex, Self.hex(from: SealedAudioBlock.blockAad(uuid: uuid, index: 2, isLast: true)))
  }

  // MARK: - Helpers

  private var kek: Data {
    return Self.data(fromHex: Self.kekHex)
  }

  /** The shared fixture directory, resolved from this test file's location. */
  private func fixtureURL(_ name: String) -> URL {
    return URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent()
      .deletingLastPathComponent()
      .deletingLastPathComponent()
      .appendingPathComponent("fixtures")
      .appendingPathComponent(name)
  }

  private func pullAll(_ manager: StreamDecryptionManager) throws -> [DecryptedChunk] {
    var chunks: [DecryptedChunk] = []
    while let chunk = try manager.readNext() {
      chunks.append(chunk)
    }

    return chunks
  }

  private static func data(fromHex hex: String) -> Data {
    var bytes: [UInt8] = []
    var index = hex.startIndex
    while index < hex.endIndex {
      let end = hex.index(index, offsetBy: 2)
      bytes.append(UInt8(hex[index..<end], radix: 16)!)
      index = end
    }

    return Data(bytes)
  }

  private static func hex(from data: Data) -> String {
    return data.map { String(format: "%02x", $0) }.joined()
  }
}
