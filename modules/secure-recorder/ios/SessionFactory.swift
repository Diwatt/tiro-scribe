import Foundation

/**
 * Creates recording sessions for SecureRecorderModule (testability seam, like AudioRecorder.sessionFactory).
 */
internal struct SessionFactory {
  private let make: (
    String,
    URL,
    KeyManagerProtocol,
    @escaping (String) throws -> CaptureSource,
    AudioConfig,
    ((StopReason, String, String) async -> Void)?
  ) -> SessionProtocol

  internal init(
    make: @escaping (
      String,
      URL,
      KeyManagerProtocol,
      @escaping (String) throws -> CaptureSource,
      AudioConfig,
      ((StopReason, String, String) async -> Void)?
    ) -> SessionProtocol
  ) {
    self.make = make
  }

  internal func create(
    sessionId: String,
    outputFile: URL,
    keyManager: KeyManagerProtocol,
    captureSourceFactory: @escaping (String) throws -> CaptureSource,
    audioConfig: AudioConfig,
    onLimitReached: ((StopReason, String, String) async -> Void)?
  ) -> SessionProtocol {
    return make(sessionId, outputFile, keyManager, captureSourceFactory, audioConfig, onLimitReached)
  }
}
