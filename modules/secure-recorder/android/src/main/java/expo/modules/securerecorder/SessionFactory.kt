package expo.modules.securerecorder

import java.io.File

/**
 * Creates recording sessions for SecureRecorderModule (testability seam, like AudioRecorder.factory).
 */
internal fun interface SessionFactory {
  fun create(
    sessionId: String,
    outputFile: File,
    keyManager: KeyManagerInterface,
    captureSourceFactory: (String) -> CaptureSource,
    audioConfig: AudioConfig,
    onLimitReached: (suspend (StopReason, String, String) -> Unit)?
  ): SessionInterface
}
