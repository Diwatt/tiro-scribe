package expo.modules.securerecorder

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * DekEnvelope – Seals the per-file data key (DEK) under the hardware-held
 * key encryption key (KEK). The KEK only ever encrypts or decrypts these
 * 32 bytes; the audio payload itself is sealed in software with the DEK,
 * so no audio-sized transfer ever crosses the secure hardware. The AAD
 * binds the wrapped key to one exact file and format version.
 */
class DekEnvelope(private val kek: SecretKey) {
  companion object {
    private const val DEK_LENGTH = 32
    private const val TAG_BITS = 128
  }

  /** Random per-file data key, generated outside any hardware boundary. */
  internal fun generateDataKey(): SecretKeySpec {
    val dek = ByteArray(DEK_LENGTH)
    SecureRandom().nextBytes(dek)
    return SecretKeySpec(dek, "AES")
  }

  /** Seals the DEK: [12-byte IV][encrypted DEK + 16-byte tag], the caller frames it. */
  internal fun wrap(dek: SecretKeySpec, aad: ByteArray): ByteArray {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, kek)
    cipher.updateAAD(aad)
    val sealed = cipher.doFinal(dek.encoded)
    return cipher.iv + sealed
  }

  /** Opens a sealed DEK produced by wrap; fails authentication on any AAD or key mismatch. */
  internal fun unwrap(wrapped: ByteArray, aad: ByteArray): SecretKeySpec {
    if (wrapped.size < SealedAudioBlock.MINIMUM_SIZE) {
      throw IllegalStateException("Wrapped data key is too short")
    }

    val iv = wrapped.copyOfRange(0, SealedAudioBlock.NONCE_LENGTH)
    val sealed = wrapped.copyOfRange(SealedAudioBlock.NONCE_LENGTH, wrapped.size)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, kek, GCMParameterSpec(TAG_BITS, iv))
    cipher.updateAAD(aad)
    return SecretKeySpec(cipher.doFinal(sealed), "AES")
  }
}
