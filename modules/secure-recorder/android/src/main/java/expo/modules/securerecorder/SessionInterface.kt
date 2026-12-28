package expo.modules.securerecorder

/**
 * Contract between SecureRecorderModule and a recording session (testability seam).
 */
internal interface SessionInterface {
  val recordingTimer: RecordingTimerInterface

  val livePcmAbsorber: LivePcmAbsorber

  var onVoiceLevel: (Double) -> Unit

  fun start(keyAlias: String): String

  fun pause(): Session.RecordedAudio

  fun resume(): String

  fun stop(): Session.RecordedAudio

  fun cleanup()

  fun getInfo(): Session.SessionInfo
}
