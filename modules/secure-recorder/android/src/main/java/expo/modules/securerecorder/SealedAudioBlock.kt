package expo.modules.securerecorder

import java.nio.ByteBuffer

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
  companion object {
    public const val SIZE_HEADER_LENGTH: Int = 4
    public const val NONCE_LENGTH: Int = 12
    public const val TAG_LENGTH: Int = 16
    public const val MINIMUM_SIZE: Int = NONCE_LENGTH + TAG_LENGTH

    /** The framed wrapped data key the header carries: nonce + 256-bit key + tag. */
    public const val WRAPPED_DATA_KEY_LENGTH: Int = NONCE_LENGTH + 32 + TAG_LENGTH

    /** The capture pipeline never seals more plaintext than one chunk per block. */
    public const val MAX_PLAINTEXT_LENGTH: Int = 16 * 1024

    /** The biggest framed block a valid file can carry: nonce + plaintext + tag. */
    public const val MAX_FRAME_SIZE: Int = NONCE_LENGTH + MAX_PLAINTEXT_LENGTH + TAG_LENGTH

    public val MAGIC: ByteArray = "TSV2".toByteArray(Charsets.US_ASCII)
    public const val FORMAT_VERSION: Int = 2
    public const val UUID_LENGTH: Int = 16
    public val HEADER_LENGTH: Int = MAGIC.size + 1 + UUID_LENGTH

    /** The whole v2 prologue: magic + version + uuid + framed wrapped data key. */
    public val HEADER_TOTAL_LENGTH: Int = HEADER_LENGTH + SIZE_HEADER_LENGTH + WRAPPED_DATA_KEY_LENGTH

    /** AAD binding the wrapped data key to this exact file and format. */
    public fun headerAad(uuid: ByteArray): ByteArray =
      MAGIC + byteArrayOf(FORMAT_VERSION.toByte()) + uuid

    /** AAD binding a sealed audio block to the file, its position and its last-block flag. */
    public fun blockAad(uuid: ByteArray, index: Int, isLast: Boolean): ByteArray =
      uuid + ByteBuffer.allocate(SIZE_HEADER_LENGTH).putInt(index).array() +
        byteArrayOf(if (isLast) 1 else 0)
  }
}
