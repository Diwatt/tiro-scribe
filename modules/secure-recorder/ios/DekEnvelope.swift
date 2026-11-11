import Foundation
import CryptoKit
import Security

/**
 * DekEnvelope – Seals the per-file data key (DEK) under the hardware-held
 * key encryption key (KEK). The KEK only ever encrypts or decrypts these
 * 32 bytes; the audio payload itself is sealed in software with the DEK,
 * so no audio-sized transfer ever crosses the secure hardware. The AAD
 * binds the wrapped key to one exact file and format version.
 */
class DekEnvelope {
  private static let dekLength = 32
  private let kek: SymmetricKey

  internal init(kek: SymmetricKey) {
    self.kek = kek
  }

  /** Random per-file data key, generated outside any hardware boundary. */
  internal func generateDataKey() -> SymmetricKey {
    return SymmetricKey(size: .bits256)
  }

  /** Seals the DEK: [12-byte nonce][encrypted DEK + 16-byte tag], the caller frames it. */
  internal func wrap(dek: SymmetricKey, aad: Data) throws -> Data {
    let plaintext = dek.withUnsafeBytes { Data($0) }
    let sealedBox = try AES.GCM.seal(plaintext, using: kek, authenticating: aad)

    var wrapped = Data(sealedBox.nonce)
    wrapped.append(sealedBox.ciphertext)
    wrapped.append(sealedBox.tag)
    return wrapped
  }

  /** Opens a sealed DEK produced by wrap; fails authentication on any AAD or key mismatch. */
  internal func unwrap(wrapped: Data, aad: Data) throws -> SymmetricKey {
    guard wrapped.count >= SealedAudioBlock.minimumSize else {
      throw SecureRecorderError.stopFailed("Wrapped data key is too short")
    }

    let sealedBox = try AES.GCM.SealedBox(combined: wrapped)
    return SymmetricKey(data: try AES.GCM.open(sealedBox, using: kek, authenticating: aad))
  }
}
