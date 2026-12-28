import Foundation

/**
 * Contract between SecureRecorderModule and a recording session (testability seam).
 */
internal protocol SessionProtocol: AnyObject {
  var recordingTimer: RecordingTimerProtocol { get }
  var livePcmAbsorber: LivePcmAbsorber { get }
  var onVoiceLevel: (Double) -> Void { get set }

  func start(keyAlias: String) throws -> String
  func pause() throws -> Session.RecordedAudio
  func resume() throws -> String
  func stop() throws -> Session.RecordedAudio
  func cleanup()
  func getInfo() -> (sessionId: String, filePath: String, isActive: Bool)
}
