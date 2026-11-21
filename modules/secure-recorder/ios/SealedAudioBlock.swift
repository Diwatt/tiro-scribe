import Foundation

/**
 * Wire format of an encrypted audio file, shared by the writer
 * (EncryptionStream) and the reader (StreamDecryptionManager).
 *
 * A v2 file is:
 * [4-byte magic "TSV2"][1-byte format version][16-byte file uuid]
 * [4-byte size][12-byte IV][wrapped data key + 16-byte GCM tag]
 * then a sequence of sealed audio blocks:
 * [4-byte size][12-byte IV][encrypted data + 16-byte GCM tag]
 * where size covers IV + data + tag, written big-endian. The audio always
 * ends with an empty sealed block carrying the isLast flag (or ends unflagged
 * when a crash happened before close, which the reader reports as interrupted).
 *
 * Vocabulary: the KEK (key encryption key) is the hardware-held key; it wraps
 * only the per-file DEK (data encryption key, 32 random bytes) that encrypts
 * the audio itself. AAD (additional authenticated data) is clear-text context
 * mixed into every GCM tag and never stored in the file: the reader recomputes
 * it from the geometry, so reordering, truncation and tampering fail the tag.
 * Layouts — wrapped key: magic ‖ version ‖ uuid; block: uuid ‖ index u32 BE ‖
 * isLast u8.
 */
class SealedAudioBlock {
  internal static let sizeHeaderLength = 4
  internal static let nonceLength = 12
  internal static let tagLength = 16
  internal static let minimumSize = nonceLength + tagLength

  /// The framed wrapped data key the header carries: nonce + 256-bit key + tag.
  internal static let wrappedDataKeyLength = nonceLength + 32 + tagLength

  /// The whole v2 prologue: magic + version + uuid + framed wrapped data key.
  internal static let headerTotalLength = headerLength + sizeHeaderLength + wrappedDataKeyLength

  /// The capture pipeline never seals more plaintext than one chunk per block.
  internal static let maxPlaintextLength = 16 * 1024

  /// The biggest framed block a valid file can carry: nonce + plaintext + tag.
  internal static let maxFrameSize = nonceLength + maxPlaintextLength + tagLength

  internal static let magic = Data("TSV2".utf8)
  internal static let formatVersion: UInt8 = 2
  internal static let uuidLength = 16
  internal static let headerLength = magic.count + 1 + uuidLength

  /** Parses the 4-byte big-endian size field. */
  internal static func parseSize(_ bytes: Data) -> Int32 {
    return Int32(bigEndian: bytes.withUnsafeBytes { $0.load(as: Int32.self) })
  }

  /** AAD binding the wrapped data key to this exact file and format. */
  internal static func headerAad(uuid: Data) -> Data {
    var aad = magic
    aad.append(formatVersion)
    aad.append(uuid)
    return aad
  }

  /** AAD binding a sealed audio block to the file, its position and its last-block flag. */
  internal static func blockAad(uuid: Data, index: Int, isLast: Bool) -> Data {
    var aad = uuid
    var bigEndianIndex = Int32(index).bigEndian
    withUnsafeBytes(of: &bigEndianIndex) { bytes in
      aad.append(contentsOf: bytes)
    }
    aad.append(isLast ? 1 : 0)
    return aad
  }
}
