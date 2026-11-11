import Foundation
import CryptoKit

/**
 * How the stream ended: a flagged final block was consumed (clean), or the
 * stream ended without one - torn tail ignored or crash before close - which
 * means the session was interrupted and the recovered audio is still usable.
 */
enum RecoveryStatus: String {
  case clean = "clean"
  case interrupted = "interrupted"

  internal func toJsString() -> String {
    return rawValue
  }
}

/**
 * Decrypts encrypted audio files block by block with a pull cursor.
 *
 * The constructor receives the KEK; the first readNext() unwraps the per-file
 * data key from the v2 header (the only KEK-sized operation) and every audio
 * block is then decrypted in software with that DEK. Blocks carry AAD (file
 * uuid + index + isLast) derived from the EOF geometry, so reordering,
 * tampering and truncation fail authentication.
 *
 * Recovery: a torn tail (crash mid-block) is ignored; a file ending without
 * the flagged final block yields RecoveryStatus.interrupted with all intact
 * audio preserved; authentication failures throw as corruption.
 *
 * readNext() decrypts and returns the next block, or nil once the file is
 * exhausted. The final empty flagged block is returned as the terminal chunk
 * (empty data, isLast=true); after it the reader is exhausted and closed.
 * close() releases the open file handle early when the consumer abandons
 * the stream.
 *
 * MEMORY SAFETY: Zero accumulation, minimal RAM usage
 * - Each call: Read -> Decrypt -> Return
 * - Constant memory usage regardless of file size
 */
class StreamDecryptionManager {
  private let encryptedFile: URL
  private let envelope: DekEnvelope
  private var fileHandle: FileHandle?
  private var bytesReadTotal: Int64 = 0
  private var isExhausted = false
  private var recovery: RecoveryStatus = .interrupted
  private var dataKey: SymmetricKey?
  private var fileUuid = Data()
  private var blockIndex = 0

  internal init(kek: Data, encryptedFile: URL) {
    self.encryptedFile = encryptedFile
    self.envelope = DekEnvelope(kek: SymmetricKey(data: kek))
  }

  /**
   * Decrypts and returns the next block, or nil when the file is exhausted.
   *
   * @throws SecureRecorderError if the file is corrupted or the format unsupported
   * @throws CryptoKitError if decryption fails
   */
  internal func readNext() throws -> DecryptedChunk? {
    if isExhausted {
      return nil
    }

    let handle = try ensureOpenHandle()
    if dataKey == nil {
      try readHeader(handle)
    }

    guard let sealedBlock = try readAudioBlock(handle) else {
      return nil
    }

    let fileSize = try FileManager.default.attributesOfItem(atPath: encryptedFile.path)[.size] as? Int64 ?? 0
    let blockEndsAtEof = bytesReadTotal >= fileSize
    let decryptedData = try decryptBlock(sealedBlock, blockEndsAtEof: blockEndsAtEof)
    blockIndex += 1

    let isLast = blockEndsAtEof && recovery == .clean
    if isLast {
      markExhausted()
    }

    return DecryptedChunk(data: decryptedData, isLast: isLast)
  }

  /** How the stream ended; meaningful once readNext() returned nil. */
  internal func recoveryStatus() -> RecoveryStatus {
    return recovery
  }

  /**
   * Releases the open file handle early. Any further readNext() call returns
   * nil, mirroring an exhausted stream.
   */
  internal func close() {
    markExhausted()
  }

  /**
   * v2 header + wrapped data key. A short read here is corruption: the
   * header is always written whole before any audio block.
   */
  private func readHeader(_ handle: FileHandle) throws {
    let header = try readExactBytes(handle, length: SealedAudioBlock.headerLength, corruptionMessage: "Corrupted file: incomplete v2 header")
    fileUuid = try parseHeaderUuid(header)

    let sizeBytes = try readExactBytes(handle, length: SealedAudioBlock.sizeHeaderLength, corruptionMessage: "Corrupted file: incomplete wrapped data key")
    let keySize = Int(SealedAudioBlock.parseSize(sizeBytes))
    guard keySize >= SealedAudioBlock.minimumSize else {
      throw SecureRecorderError.stopFailed("Invalid wrapped key size: \(keySize)")
    }

    let wrapped = try readExactBytes(handle, length: keySize, corruptionMessage: "Corrupted file: incomplete wrapped data key")
    dataKey = try envelope.unwrap(wrapped: wrapped, aad: SealedAudioBlock.headerAad(uuid: fileUuid))
  }

  /** Validates magic and format version, returns the file uuid. */
  private func parseHeaderUuid(_ header: Data) throws -> Data {
    let magicLength = SealedAudioBlock.magic.count
    guard header.prefix(magicLength) == SealedAudioBlock.magic else {
      throw SecureRecorderError.stopFailed("Unsupported encrypted audio format (missing v2 header)")
    }
    guard header[magicLength] == SealedAudioBlock.formatVersion else {
      throw SecureRecorderError.stopFailed("Unsupported encrypted audio format version")
    }

    return Data(header.suffix(from: magicLength + 1))
  }

  /**
   * Reads the next framed audio block. A torn tail (crash mid-write) is
   * ignored: the stream ends as interrupted with the intact audio preserved.
   */
  private func readAudioBlock(_ handle: FileHandle) throws -> Data? {
    guard let blockSize = try readBlockSize(handle) else {
      return nil
    }

    var sealedBlock = Data()
    while sealedBlock.count < blockSize {
      let chunk = handle.readData(ofLength: blockSize - sealedBlock.count)
      if chunk.isEmpty {
        return ignoreTornTail()
      }
      sealedBlock.append(chunk)
    }
    bytesReadTotal += Int64(blockSize)

    return sealedBlock
  }

  /** Reads the 4-byte block size; nil at clean EOF or torn tail. */
  private func readBlockSize(_ handle: FileHandle) throws -> Int? {
    let sizeHeader = handle.readData(ofLength: SealedAudioBlock.sizeHeaderLength)
    if sizeHeader.isEmpty {
      markExhausted()

      return nil
    }
    if sizeHeader.count < SealedAudioBlock.sizeHeaderLength {
      ignoreTornTail()

      return nil
    }
    bytesReadTotal += Int64(SealedAudioBlock.sizeHeaderLength)

    let declaredSize = SealedAudioBlock.parseSize(sizeHeader)
    guard declaredSize >= SealedAudioBlock.minimumSize else {
      throw SecureRecorderError.stopFailed("Invalid chunk size: \(declaredSize)")
    }

    return Int(declaredSize)
  }

  /** Marks the stream interrupted (crash before close) and exhausts it. */
  private func ignoreTornTail() -> Data? {
    recovery = .interrupted
    markExhausted()

    return nil
  }

  /** Reads exactly `length` bytes, advancing the stream cursor; throws on short read. */
  private func readExactBytes(_ handle: FileHandle, length: Int, corruptionMessage: String) throws -> Data {
    var buffer = Data()
    while buffer.count < length {
      let chunk = handle.readData(ofLength: length - buffer.count)
      if chunk.isEmpty {
        throw SecureRecorderError.stopFailed(corruptionMessage)
      }
      buffer.append(chunk)
    }
    bytesReadTotal += Int64(length)

    return buffer
  }

  /** Decrypts a sealed block: [12-byte nonce][data + 16-byte GCM tag], AAD-bound. */
  private func decryptBlock(_ sealedBlock: Data, blockEndsAtEof: Bool) throws -> Data {
    let blockBytes = [UInt8](sealedBlock)
    let iv = Data(blockBytes[0..<SealedAudioBlock.nonceLength])
    let encryptedDataWithTag = Data(blockBytes[SealedAudioBlock.nonceLength...])

    if !blockEndsAtEof {
      return try decryptWithAad(iv: iv, encryptedDataWithTag: encryptedDataWithTag, isLast: false)
    }

    // The final physical block is ambiguous by construction: a clean close
    // flagged it isLast=1, a crash before close left it isLast=0. Try the
    // flagged reading first, fall back to the interrupted one; a block that
    // validates with neither is real corruption.
    do {
      let decrypted = try decryptWithAad(iv: iv, encryptedDataWithTag: encryptedDataWithTag, isLast: true)
      recovery = .clean

      return decrypted
    } catch {
      let flaggedFailure = error
      do {
        let decrypted = try decryptWithAad(iv: iv, encryptedDataWithTag: encryptedDataWithTag, isLast: false)
        recovery = .interrupted

        return decrypted
      } catch {
        throw flaggedFailure
      }
    }
  }

  private func decryptWithAad(iv: Data, encryptedDataWithTag: Data, isLast: Bool) throws -> Data {
    let dek = try requireDataKey()
    let nonce = try AES.GCM.Nonce(data: iv)
    let sealedBox = try AES.GCM.SealedBox(
      nonce: nonce,
      ciphertext: encryptedDataWithTag.dropLast(SealedAudioBlock.tagLength),
      tag: encryptedDataWithTag.suffix(SealedAudioBlock.tagLength)
    )
    let aad = SealedAudioBlock.blockAad(uuid: fileUuid, index: blockIndex, isLast: isLast)

    return try AES.GCM.open(sealedBox, using: dek, authenticating: aad)
  }

  private func requireDataKey() throws -> SymmetricKey {
    guard let dataKey = dataKey else {
      throw SecureRecorderError.stopFailed("Data key unavailable")
    }

    return dataKey
  }

  private func ensureOpenHandle() throws -> FileHandle {
    if let handle = fileHandle {
      return handle
    }

    let handle = try FileHandle(forReadingFrom: encryptedFile)
    fileHandle = handle

    return handle
  }

  private func markExhausted() {
    isExhausted = true
    fileHandle?.closeFile()
    fileHandle = nil
  }
}
