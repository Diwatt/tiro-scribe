import XCTest
import CryptoKit
@testable import SecureRecorder

/**
 * Unit tests for DekEnvelope: the hardware-held KEK seals a 32-byte per-file
 * data key; the AAD binds the wrapped key to one file identity and format.
 *
 * ISOMORPHIC: These tests mirror the Android DekEnvelopeTest
 * to ensure identical behavior across platforms.
 */
class DekEnvelopeTests: XCTestCase {

  private var kek: SymmetricKey!
  private var envelope: DekEnvelope!
  private var aad: Data!

  override func setUp() {
    super.setUp()

    kek = SymmetricKey(size: .bits256)
    envelope = DekEnvelope(kek: kek)
    aad = SealedAudioBlock.headerAad(uuid: Data(repeating: 7, count: SealedAudioBlock.uuidLength))
  }

  override func tearDown() {
    kek = nil
    envelope = nil
    aad = nil

    super.tearDown()
  }

  // MARK: - generateDataKey() tests

  func testGenerateDataKeyReturnsA32ByteKey() {
    let dek = envelope.generateDataKey()

    XCTAssertEqual(32, keyData(dek).count, "The data key must be 256-bit AES")
  }

  func testGenerateDataKeyReturnsAFreshKeyEachCall() {
    let first = envelope.generateDataKey()
    let second = envelope.generateDataKey()

    XCTAssertNotEqual(keyData(first), keyData(second), "Each call must mint a fresh key")
  }

  // MARK: - wrap / unwrap tests

  func testWrapThenUnwrapRoundTripsTheDataKey() throws {
    let dek = envelope.generateDataKey()

    let wrapped = try envelope.wrap(dek: dek, aad: aad)
    let opened = try envelope.unwrap(wrapped: wrapped, aad: aad)

    XCTAssertEqual(keyData(dek), keyData(opened), "Unwrap must restore the exact data key")
  }

  func testWrappedKeyIs60BytesWithAUniqueNonceEachWrap() throws {
    let dek = envelope.generateDataKey()

    let first = try envelope.wrap(dek: dek, aad: aad)
    let second = try envelope.wrap(dek: dek, aad: aad)

    // 12-byte nonce + 32-byte key + 16-byte tag
    XCTAssertEqual(60, first.count)
    XCTAssertEqual(60, second.count)
    XCTAssertNotEqual(
      first.prefix(SealedAudioBlock.nonceLength),
      second.prefix(SealedAudioBlock.nonceLength),
      "Each wrap must use a fresh nonce"
    )
  }

  func testUnwrapFailsWhenTheAadDiffers() throws {
    let dek = envelope.generateDataKey()
    let wrapped = try envelope.wrap(dek: dek, aad: aad)
    let otherAad = SealedAudioBlock.headerAad(uuid: Data(repeating: 8, count: SealedAudioBlock.uuidLength))

    XCTAssertThrowsError(try envelope.unwrap(wrapped: wrapped, aad: otherAad), "A different AAD must fail authentication")
  }

  func testUnwrapFailsWithAForeignKek() throws {
    let dek = envelope.generateDataKey()
    let wrapped = try envelope.wrap(dek: dek, aad: aad)

    let foreignEnvelope = DekEnvelope(kek: SymmetricKey(size: .bits256))

    XCTAssertThrowsError(try foreignEnvelope.unwrap(wrapped: wrapped, aad: aad), "A foreign KEK must fail authentication")
  }

  func testUnwrapFailsOnATruncatedWrappedKey() throws {
    let dek = envelope.generateDataKey()
    let wrapped = try envelope.wrap(dek: dek, aad: aad)

    XCTAssertThrowsError(try envelope.unwrap(wrapped: wrapped.dropLast(), aad: aad), "A truncated wrapped key must fail")
  }

  func testUnwrapRejectsAnUndersizedWrappedKey() {
    XCTAssertThrowsError(try envelope.unwrap(wrapped: Data(repeating: 0, count: 12), aad: aad)) { error in
      if let recorderError = error as? SecureRecorderError,
         case .stopFailed(let message) = recorderError {
        XCTAssertEqual("Wrapped data key is too short", message)
      } else {
        XCTFail("Expected SecureRecorderError.stopFailed, got \(error)")
      }
    }
  }

  // MARK: - Helpers

  private func keyData(_ key: SymmetricKey) -> Data {
    return key.withUnsafeBytes { Data($0) }
  }
}
