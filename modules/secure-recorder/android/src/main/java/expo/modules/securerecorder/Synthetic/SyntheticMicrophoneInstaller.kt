package expo.modules.securerecorder.synthetic

import expo.modules.securerecorder.SecureRecorderModule
import expo.modules.securerecorder.exception.InitializationException

/**
 * The installer of the synthetic microphone (dev-only tool): writes the
 * module's captureSourceOverride so every session reads its bytes from the WAV
 * replay, and clears it on uninstall. The production code path never writes
 * the override. Second of the two independent gates: install refuses a
 * non-debuggable app even when called straight from native code, past the
 * module entry point.
 */
internal object SyntheticMicrophoneInstaller {
  private var factory: SyntheticMicrophoneFactory? = null

  internal fun install(module: SecureRecorderModule, wavPath: String, playbackSpeed: Double) {
    if (!module.isAppDebuggable()) {
      throw InitializationException("Synthetic microphone is only compiled into development builds")
    }

    val nextFactory = SyntheticMicrophoneFactory.fromWav(wavPath, playbackSpeed)
    factory?.close()
    factory = nextFactory
    module.captureSourceOverride = { sessionId -> nextFactory.create(sessionId) }
  }

  internal fun uninstall(module: SecureRecorderModule) {
    module.captureSourceOverride = null
    factory?.close()
    factory = null
  }

  /** Suspends until the installed replay exhausts its file - the DEV-only
   * signal the bench stops the capture on, in place of a JS timer that never
   * fires during a long replay. */
  internal suspend fun waitForExhaustion() {
    val current = synchronized(this) { factory }
      ?: throw InitializationException("No synthetic microphone installed")

    current.waitForExhaustion()
  }
}
