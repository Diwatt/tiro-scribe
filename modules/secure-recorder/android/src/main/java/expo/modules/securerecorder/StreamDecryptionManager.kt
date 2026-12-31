package expo.modules.securerecorder

import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * How the stream ended: a flagged final block was consumed (Clean), or the
 * stream ended without one — torn tail ignored or crash before close — which
 * means the session was interrupted and the recovered audio is still usable.
 */
enum class RecoveryStatus {
  Clean,
  Interrupted;

  fun toJsString(): String = name.lowercase()
}

/**
 * Decrypts encrypted audio files block by block with a pull cursor.
 *
 * The constructor receives the hardware-held KEK; the first readNext() unwraps
 * the per-file data key from the v2 header (the only hardware-sized operation)
 * and every audio block is then decrypted in software with that DEK. Blocks
 * carry AAD (file uuid + index + isLast) derived from the EOF geometry, so
 * reordering, tampering and truncation fail authentication.
 *
 * Recovery: a torn tail (crash mid-block) is ignored; a file ending without
 * the flagged final block yields RecoveryStatus.Interrupted with all intact
 * audio preserved; authentication failures throw as corruption.
 *
 * readNext() decrypts and returns the next block, or null once the file is
 * exhausted. The final empty flagged block is returned as the terminal chunk
 * (empty data, isLast=true); after it the reader is exhausted and closed.
 * close() releases the open file handle early when the consumer abandons the
 * stream.
 *
 * MEMORY SAFETY: Zero accumulation, minimal RAM usage
 * - Each call: Read → Decrypt → Return
 * - Constant memory usage regardless of file size
 */
class StreamDecryptionManager(
  private val kek: SecretKey,
  private val encryptedFile: File
) {
  private var inputStream: FileInputStream? = null
  private var bytesReadTotal = 0L
  private var exhausted = false
  private var recoveryStatus = RecoveryStatus.Interrupted
  private var dataKey: SecretKeySpec? = null
  private var fileUuid = ByteArray(0)
  private var blockIndex = 0
  private val envelope = DekEnvelope(kek)
  /** One provider lookup per reader: every block re-initializes this instance
   * with its own key and IV, so no cipher state ever crosses readers. */
  private val cipher: Cipher = Cipher.getInstance("AES/GCM/NoPadding")

  /**
   * Decrypts and returns the next block, or null when the file is exhausted.
   *
   * @throws IllegalStateException if the file is corrupted or the format unsupported
   * @throws Exception if decryption fails
   */
  internal fun readNext(): DecryptedChunk? {
    if (exhausted) {
      return null
    }

    val stream = ensureOpenStream()
    if (dataKey == null) {
      readHeader(stream)
    }

    val sealedBlock = readAudioBlock(stream) ?: return null

    val blockEndsAtEof = bytesReadTotal >= encryptedFile.length()
    val decryptedData = decryptBlock(sealedBlock, blockEndsAtEof)
    blockIndex += 1

    if (blockEndsAtEof && recoveryStatus == RecoveryStatus.Clean) {
      markExhausted()
    }

    return DecryptedChunk(decryptedData, blockEndsAtEof && recoveryStatus == RecoveryStatus.Clean)
  }

  /** How the stream ended; meaningful once readNext() returned null. */
  internal fun recoveryStatus(): RecoveryStatus {
    return recoveryStatus
  }

  /**
   * Releases the open file handle early. Any further readNext() call returns
   * null, mirroring an exhausted stream.
   */
  internal fun close() {
    markExhausted()
  }

  /**
   * v2 header + wrapped data key, strict: a short read here is corruption,
   * the header is always written whole before any audio block.
   */
  private fun readHeader(stream: FileInputStream) {
    val header = readExactBytes(stream, SealedAudioBlock.HEADER_LENGTH) {
      "Corrupted file: incomplete v2 header"
    }
    bytesReadTotal += header.size

    val magic = header.copyOfRange(0, SealedAudioBlock.MAGIC.size)
    if (!magic.contentEquals(SealedAudioBlock.MAGIC)) {
      throw IllegalStateException("Unsupported encrypted audio format (missing v2 header)")
    }
    if (header[SealedAudioBlock.MAGIC.size].toInt() != SealedAudioBlock.FORMAT_VERSION) {
      throw IllegalStateException("Unsupported encrypted audio format version")
    }
    fileUuid = header.copyOfRange(SealedAudioBlock.MAGIC.size + 1, header.size)

    val sizeHeader = readExactBytes(stream, SealedAudioBlock.SIZE_HEADER_LENGTH) {
      "Corrupted file: incomplete wrapped data key"
    }
    val chunkSize = ByteBuffer.wrap(sizeHeader).int
    if (chunkSize < SealedAudioBlock.MINIMUM_SIZE) {
      throw IllegalStateException("Invalid wrapped key size: $chunkSize")
    }
    bytesReadTotal += SealedAudioBlock.SIZE_HEADER_LENGTH

    val wrapped = readExactBytes(stream, chunkSize) {
      "Corrupted file: incomplete wrapped data key"
    }
    bytesReadTotal += chunkSize
    dataKey = envelope.unwrap(wrapped, SealedAudioBlock.headerAad(fileUuid))
  }

  /**
   * Reads the next framed audio block. A torn tail (crash mid-write) is
   * ignored: the stream ends as Interrupted with the intact audio preserved.
   */
  private fun readAudioBlock(stream: FileInputStream): ByteArray? {
    val sizeHeader = ByteArray(SealedAudioBlock.SIZE_HEADER_LENGTH)
    var headerRead = 0
    while (headerRead < sizeHeader.size) {
      val read = stream.read(sizeHeader, headerRead, sizeHeader.size - headerRead)
      if (read == -1) break
      headerRead += read
    }
    if (headerRead == 0) {
      markExhausted()
      return null
    }
    if (headerRead < sizeHeader.size) {
      return ignoreTornTail()
    }
    bytesReadTotal += SealedAudioBlock.SIZE_HEADER_LENGTH

    val chunkSize = ByteBuffer.wrap(sizeHeader).int
    if (chunkSize < SealedAudioBlock.MINIMUM_SIZE) {
      throw IllegalStateException("Invalid chunk size: $chunkSize")
    }

    val sealedBlock = ByteArray(chunkSize)
    var totalRead = 0
    while (totalRead < chunkSize) {
      val read = stream.read(sealedBlock, totalRead, chunkSize - totalRead)
      if (read == -1) {
        return ignoreTornTail()
      }
      totalRead += read
    }
    bytesReadTotal += chunkSize

    return sealedBlock
  }

  /** Marks the stream interrupted (crash before close) and exhausts it. */
  private fun ignoreTornTail(): ByteArray? {
    recoveryStatus = RecoveryStatus.Interrupted
    markExhausted()

    return null
  }

  private fun readExactBytes(stream: FileInputStream, length: Int, onShortRead: () -> String): ByteArray {
    val buffer = ByteArray(length)
    var totalRead = 0
    while (totalRead < length) {
      val read = stream.read(buffer, totalRead, length - totalRead)
      if (read == -1) {
        throw IllegalStateException(onShortRead())
      }
      totalRead += read
    }

    return buffer
  }

  /** Decrypts a sealed block: [12-byte IV][data + 16-byte GCM tag], AAD-bound. */
  private fun decryptBlock(sealedBlock: ByteArray, blockEndsAtEof: Boolean): ByteArray {
    val dek = dataKey ?: throw IllegalStateException("Data key unavailable")
    val iv = sealedBlock.copyOfRange(0, SealedAudioBlock.NONCE_LENGTH)
    val encryptedDataWithTag = sealedBlock.copyOfRange(SealedAudioBlock.NONCE_LENGTH, sealedBlock.size)

    if (!blockEndsAtEof) {
      return decryptWithAad(iv, encryptedDataWithTag, isLast = false)
    }

    // The final physical block is ambiguous by construction: a clean close
    // flagged it isLast=1, a crash before close left it isLast=0. Try the
    // flagged reading first, fall back to the interrupted one; a block that
    // validates with neither is real corruption.
    return try {
      decryptWithAad(iv, encryptedDataWithTag, isLast = true).also {
        recoveryStatus = RecoveryStatus.Clean
      }
    } catch (flaggedFailure: Exception) {
      try {
        decryptWithAad(iv, encryptedDataWithTag, isLast = false).also {
          recoveryStatus = RecoveryStatus.Interrupted
        }
      } catch (_unflaggedFailure: Exception) {
        throw flaggedFailure
      }
    }
  }

  private fun decryptWithAad(iv: ByteArray, encryptedDataWithTag: ByteArray, isLast: Boolean): ByteArray {
    val dek = dataKey ?: throw IllegalStateException("Data key unavailable")
    cipher.init(Cipher.DECRYPT_MODE, dek, GCMParameterSpec(SealedAudioBlock.TAG_LENGTH * 8, iv))
    cipher.updateAAD(SealedAudioBlock.blockAad(fileUuid, blockIndex, isLast))

    return cipher.doFinal(encryptedDataWithTag)
  }

  private fun ensureOpenStream(): FileInputStream {
    return inputStream ?: FileInputStream(encryptedFile).also { inputStream = it }
  }

  private fun markExhausted() {
    exhausted = true
    inputStream?.close()
    inputStream = null
  }
}
