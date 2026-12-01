#if DEBUG
import Foundation

/**
 * The debug installer of the synthetic microphone: writes the module's
 * captureSourceOverride so every session reads its bytes from the WAV replay,
 * and clears it on uninstall. The production code path never writes the
 * override (isomorphic with Android SyntheticMicrophoneInstaller).
 */
internal enum SyntheticMicrophoneInstaller {
  private static var factory: SyntheticMicrophoneFactory?

  internal static func install(on module: SecureRecorderModule, wavPath: String, playbackSpeed: Double) throws {
    let nextFactory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavPath, playbackSpeed: playbackSpeed)

    factory?.close()
    factory = nextFactory
    module.captureSourceOverride = { sessionId in nextFactory.create(sessionId: sessionId) }
  }

  internal static func uninstall(from module: SecureRecorderModule) {
    module.captureSourceOverride = nil
    factory?.close()
    factory = nil
  }

  /** Suspends until the installed replay exhausts its file - the DEV-only
   * signal the bench stops the capture on, in place of a JS timer that never
   * fires during a long replay. */
  internal static func waitForExhaustion() async throws {
    guard let factory else {
      throw SecureRecorderError.initializationFailed("No synthetic microphone installed")
    }

    await factory.waitForExhaustion()
  }
}
#endif
