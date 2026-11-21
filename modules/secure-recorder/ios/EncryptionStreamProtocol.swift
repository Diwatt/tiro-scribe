import Foundation

/**
 * Protocol for encryption stream operations (for testability)
 * 
 * Allows mocking EncryptionStream in tests without requiring real file I/O
 */
internal protocol EncryptionStreamProtocol {
  func initialize() throws
  func write(data: Data) throws
  func flush() throws
  func close()

  /// Plaintext bytes written so far: the audio duration the file actually carries.
  func getPlaintextByteCount() -> Int
}

extension EncryptionStream: EncryptionStreamProtocol {}
