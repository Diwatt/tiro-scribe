import Foundation
import AVFoundation

/**
 * Manages a single recording session for iOS/iPadOS
 * 
 * Orchestrates recording components (Facade pattern). Coordinates audio recording,
 * encryption, timing, and event handling. Manages session lifecycle from
 * initialization through cleanup.
 * 
 * iOS/iPadOS SPECIFICITY:
 * - Uses Swift async/await for asynchronous operations
 * - start() throws SecureRecorderError
 * - Reads its bytes through the CaptureSource boundary (the microphone by
 *   default, a WAV replay when the dev installer wired one)
 * - Separate initializeEventHandler() method (needed for weak self capture)
 * - getInfo() returns tuple (sessionId, filePath, isActive)
 * - Explicitly removes existing file before recording (FileManager.removeItem)
 * - cleanup() has no try-catch (simpler cleanup, errors are non-critical)
 */
class Session: SessionProtocol {
  private let keyManager: KeyManagerProtocol
  private let captureSourceFactory: (String) throws -> CaptureSource
  private let audioConfig: AudioConfig
  private let limiter: LimitRegistryProtocol
  private let onLimitReached: ((StopReason, String, String) async -> Void)?
  private let encryptionStreamFactory: (Data, URL) throws -> EncryptionStreamProtocol
  private let sessionId: String
  private let outputFile: URL
  private var encryptionStream: EncryptionStreamProtocol!
  private var captureSource: CaptureSource!
  private var eventHandler: EventHandler!
  private var pipeline: Pipeline?
  private var recordingJob: Task<Void, Never>?
  
  internal let recordingTimer: RecordingTimerProtocol = RecordingTimer()
  
  /// The live pcm absorber on this session's capture bytes: activated by the
  /// JS live pcm stream, fed by the Pipeline whether activated or not (the
  /// sample counter must stay aligned with the encrypted file from the very
  /// first capture sample).
  internal let livePcmAbsorber = LivePcmAbsorber()

  internal var onVoiceLevel: (Double) -> Void = { _ in }
  
  internal init(
    sessionId: String,
    outputFile: URL,
    keyManager: KeyManagerProtocol,
    captureSourceFactory: @escaping (String) throws -> CaptureSource,
    audioConfig: AudioConfig,
    limiter: LimitRegistry = LimitRegistry(),
    onLimitReached: ((StopReason, String, String) async -> Void)? = nil,
    encryptionStreamFactory: @escaping (Data, URL) throws -> EncryptionStreamProtocol = { kek, outputFile in
      EncryptionStream(kek: kek, outputFile: outputFile)
    }
  ) {
    self.sessionId = sessionId
    self.outputFile = outputFile
    self.keyManager = keyManager
    self.captureSourceFactory = captureSourceFactory
    self.audioConfig = audioConfig
    self.limiter = limiter
    self.onLimitReached = onLimitReached
    self.encryptionStreamFactory = encryptionStreamFactory
  }
  
  private func initializeEventHandler() {
    eventHandler = EventHandler(
      sessionId: sessionId,
      outputFile: outputFile,
      recordingTimer: recordingTimer,
      onStop: { [weak self] in
        guard let self = self else { throw SecureRecorderError.initializationFailed("Session deallocated") }
        return try self.stop().filePath
      },
      onLimitReached: onLimitReached
    )
  }
  
  /**
   * Start recording session
   * Initializes encryption and audio capture
   * 
   * @return File path where encrypted audio is being written
   * @throws SecureRecorderError if initialization fails
   */
  internal func start(keyAlias: String) throws -> String {
    let startTs = Date()
    print("[SecureRecorder][Session] start requested, sessionId=\(sessionId) at \(startTs)")
    // Get or create encryption key
    let key = try keyManager.getOrCreateKey(alias: keyAlias)
    
    // Remove file ONLY on fresh start (not resume)
    if FileManager.default.fileExists(atPath: outputFile.path) {
      try FileManager.default.removeItem(at: outputFile)
    }
    
    // A fresh capture restarts the shared sample counter at zero (resume keeps it)
    livePcmAbsorber.reset()
    
    // Initialize encryption stream
    encryptionStream = try encryptionStreamFactory(key, outputFile)
    try encryptionStream.initialize()
    
    try startAudioCapture()
    
    return outputFile.path
  }
  
  /**
   * Start audio capture and pipeline processing
   * 
   * Extracted from start() to allow reuse by resume().
   * Creates pipeline, starts audio recording, and launches processing loop.
   */
  private func startAudioCapture() throws {
    // Start the capture source (the microphone, or the dev synthetic source)
    let source = try captureSourceFactory(sessionId)
    try source.startRecording()
    captureSource = source
    
    initializeEventHandler()
    
    recordingTimer.activate()
    
    pipeline = Pipeline(
      captureSource: source,
      encryptionStream: encryptionStream,
      audioConfig: audioConfig,
      outputFile: outputFile,
      limiter: limiter,
      recordingTimer: recordingTimer,
      onLimitReached: { [weak self] reason in
        self?.eventHandler.onLimitReached(reason: reason)
      },
      onError: { [weak self] message in
        self?.eventHandler.onError(message: message)
      },
      livePcmAbsorber: livePcmAbsorber,
      onVoiceLevel: onVoiceLevel
    )
    
    guard let pipelineRef = pipeline else {
      recordingTimer.deactivate()
      throw SecureRecorderError.initializationFailed("Pipeline not initialized")
    }
    
    recordingJob = Task { [weak pipelineRef] in
      pipelineRef?.process()
    }
  }
  
  /**
   * Pause recording session
   * Stops audio capture but keeps encryption stream open for resume
   * 
   * @return File path where encrypted audio is written
   * @throws SecureRecorderError if pause fails
   */
  internal func pause() throws -> Session.RecordedAudio {
    guard recordingTimer.isActive else {
      throw SecureRecorderError.noRecordingInProgress
    }

    // Cancel recording job (isomorphic: matches Android recordingJob.cancel())
    recordingJob?.cancel()
    recordingJob = nil

    // Stop the capture source
    if captureSource != nil {
      captureSource.stopRecording()
    }

    // Flush buffered audio to disk (encryption stream stays open), then report
    // the audio duration written so far - same measurement basis as stop()
    try encryptionStream.flush()
    let measuredDurationMs = encryptionStream.getPlaintextByteCount() * 1000 / audioConfig.bytesPerSecond

    recordingTimer.deactivate()
    pipeline = nil
    captureSource = nil

    return Session.RecordedAudio(filePath: outputFile.path, measuredDurationMs: measuredDurationMs)
  }
  
  /**
   * Resume recording session
   * Restarts audio capture to existing encryption stream
   * 
   * @return File path where encrypted audio is written
   * @throws SecureRecorderError if resume fails
   */
  internal func resume() throws -> String {
    guard !recordingTimer.isActive else {
      throw SecureRecorderError.recordingInProgress
    }
    
    guard encryptionStream != nil else {
      throw SecureRecorderError.initializationFailed("No encryption stream to resume")
    }
    
    try startAudioCapture()
    
    return outputFile.path
  }
  
  /**
   * Stop recording session
   * Finalizes encryption and stops audio capture
   * 
   * @return File path where encrypted audio was written
   * @throws SecureRecorderError if finalization fails
   */
  internal func stop() throws -> Session.RecordedAudio {
    let stopTs = Date()
    print("[SecureRecorder][Session] stop requested, sessionId=\(sessionId) at \(stopTs)")
    // Cancel the recording job first: no pipeline write races the stream close
    // (isomorphic: matches Android Session.stop())
    recordingJob?.cancel()
    recordingJob = nil

    // Stop the capture source
    if captureSource != nil {
      captureSource.stopRecording()
    }

    // The pending lots stay readable for the consumer's final pull
    livePcmAbsorber.markEnded()

    // The measured audio duration is the plaintext the stream actually wrote,
    // not the wall clock of the caller
    var measuredDurationMs = 0
    if encryptionStream != nil {
      encryptionStream.close()
      measuredDurationMs = encryptionStream.getPlaintextByteCount() * 1000 / audioConfig.bytesPerSecond
    }

    // Deactivate timer
    recordingTimer.deactivate()

    captureSource = nil
    pipeline = nil

    return Session.RecordedAudio(filePath: outputFile.path, measuredDurationMs: measuredDurationMs)
  }
  
  /**
   * Cleanup session resources
   * Safe to call even if session wasn't fully initialized
   */
  internal func cleanup() {
    recordingJob?.cancel()
    recordingJob = nil

    if captureSource != nil {
      captureSource.stopRecording()
    }
    
    // Close encryption stream safely
    if encryptionStream != nil {
      encryptionStream.close()
    }
    
    recordingTimer.deactivate()
    captureSource = nil
    pipeline = nil
    livePcmAbsorber.dispose()
  }
  
  /**
   * Get session information
   */
  internal func getInfo() -> (sessionId: String, filePath: String, isActive: Bool) {
    return (sessionId, outputFile.path, recordingTimer.isActive)
  }

  /// The file written and the audio duration it actually carries, measured by
  /// the encryption stream instead of the caller's wall clock.
  internal struct RecordedAudio {
    internal let filePath: String
    internal let measuredDurationMs: Int
  }
}
