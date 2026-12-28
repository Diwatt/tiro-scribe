import ExpoModulesCore
import AVFoundation
import Foundation

/**
 * Expo module for SecureRecorder on iOS/iPadOS
 * 
 * Thin wrapper that delegates to Session. Provides Expo module interface for
 * starting/stopping recordings, checking permissions, and decrypting audio files.
 * Manages session lifecycle and emits status change events.
 * 
 * iOS/iPadOS SPECIFICITY:
 * - Async methods (Swift async/await)
 * - Uses applicationSupportDirectory for file storage (FileManager.url(for:in:appropriateFor:create:))
 * - Permission check via AVAudioSession.recordPermission
 * - Error enum (SecureRecorderError) with code property
 * - KeyManager initialized without context (no context needed for Keychain)
 * 
 * ERROR CODE MAPPING (to TypeScript SecureRecorderError.code):
 * - .recordingInProgress → "RECORDING_IN_PROGRESS"
 * - .noRecordingInProgress → "NO_RECORDING_IN_PROGRESS"
 * - .permissionDenied → "PERMISSION_DENIED"
 * - .initializationFailed → "INITIALIZATION_FAILED"
 * - .keychainError → "KEYCHAIN_ERROR"
 * - .recordingFailed → "RECORDING_FAILED"
 * - .stopFailed → "STOP_FAILED"
 * 
 * All errors include code property that Expo framework converts to JavaScript {code, message} objects.
 */
public class SecureRecorderModule: Module {
  private lazy var keyManager: KeyManager = { KeyManager() }()
  private lazy var audioConfig: AudioConfig = { AudioConfig() }()
  private lazy var audioRecorder: AudioRecorder = { AudioRecorder(audioConfig: audioConfig) }()
  private var currentSession: SessionProtocol?
  // Dev-only branch point: written by SyntheticMicrophoneInstaller only, read
  // by the production start below so a dev build replays a WAV file through
  // the exact production session. The runtime gates refuse to wire it on a
  // non-debuggable app.
  internal var captureSourceOverride: ((String) throws -> CaptureSource)? = nil

  internal var sessionFactory: SessionFactory = SessionFactory {
    sessionId, outputFile, keyManager, captureSourceFactory, audioConfig, onLimitReached in
    return Session(
      sessionId: sessionId,
      outputFile: outputFile,
      keyManager: keyManager,
      captureSourceFactory: captureSourceFactory,
      audioConfig: audioConfig,
      onLimitReached: onLimitReached
    )
  }

  private lazy var voiceLevelEmitter: VoiceLevelEmitter = VoiceLevelEmitter { [weak self] levelDbfs in
    self?.sendEvent("onVoiceLevelChanged", ["levelDbfs": levelDbfs])
  }
  // v2 alias: the envelope design wraps a per-file data key under this KEK,
  // so the key material itself is regenerated, not migrated.
  private let keyAlias = "secure_recorder_kek_v2"
  private var decryptedStreamReaders: [String: StreamDecryptionManager] = [:]

  /// The open live pcm stream, when the consumer opened one: opened before a
  /// capture it wires the next session's absorber, opened mid-capture it
  /// activates the running session's absorber directly.
  private var livePcmStreamId: String?

  /// The absorber of the last ended session, kept readable so the consumer
  /// pulls its pending lots through after stop() cleared currentSession.
  private var endedLivePcmAbsorber: LivePcmAbsorber?

  public func definition() -> ModuleDefinition {
    Name("SecureRecorder")
    
    Events("onRecordingStatusChanged", "onVoiceLevelChanged")

    OnCreate {
      self.voiceLevelEmitter.startObserving()
    }

    OnDestroy {
      self.voiceLevelEmitter.stopObserving()
    }
    
    AsyncFunction("start") { (sessionId: String) -> String in
      return try await self.start(sessionId: sessionId)
    }
    
    AsyncFunction("stop") {
      let recordedAudio = try await self.stop()
      return ["filePath": recordedAudio.filePath, "measuredDurationMs": recordedAudio.measuredDurationMs] as [String: Any]
    }
    
    AsyncFunction("pause") {
      let recordedAudio = try await self.pause()
      return ["filePath": recordedAudio.filePath, "measuredDurationMs": recordedAudio.measuredDurationMs] as [String: Any]
    }
    
    AsyncFunction("resume") {
      return try await self.resume()
    }
    
    AsyncFunction("getStatus") {
      return self.status()
    }
    
    AsyncFunction("hasPermission") {
      return self.hasPermission()
    }

    // DEV-only tool, gated at runtime: registered in release too, where it
    // refuses on a non-debuggable app (isomorphic module surface on every build).
    AsyncFunction("installSyntheticMicrophone") { (wavPath: String, playbackSpeed: Double) -> Void in
      #if DEBUG
      try SyntheticMicrophoneInstaller.install(on: self, wavPath: wavPath, playbackSpeed: playbackSpeed)
      #else
      throw SecureRecorderError.initializationFailed("Synthetic microphone is only compiled into development builds")
      #endif
    }

    AsyncFunction("uninstallSyntheticMicrophone") { () -> Void in
      #if DEBUG
      SyntheticMicrophoneInstaller.uninstall(from: self)
      #endif
    }

    AsyncFunction("waitForSyntheticExhaustion") { () -> Void in
      #if DEBUG
      try await SyntheticMicrophoneInstaller.waitForExhaustion()
      #else
      throw SecureRecorderError.initializationFailed("Synthetic microphone is only compiled into development builds")
      #endif
    }

    AsyncFunction("measureRecordedAudio") { (encryptedPath: String) -> Int in
      return try self.measureRecordedAudio(encryptedPath: encryptedPath)
    }

    AsyncFunction("destroy") { (encryptedPath: String) -> Void in
      return try self.destroy(encryptedPath: encryptedPath)
    }

    AsyncFunction("openDecryptedStream") { (encryptedPath: String) -> String in
      return try await self.openDecryptedStream(encryptedPath: encryptedPath)
    }

    AsyncFunction("readNextChunk") { (readerId: String) -> [String: Any] in
      return try await self.readNextChunk(readerId: readerId)
    }

    AsyncFunction("closeDecryptedStream") { (readerId: String) -> Void in
      return try await self.closeDecryptedStream(readerId: readerId)
    }

    AsyncFunction("startLivePcmStream") { () -> String in
      return self.startLivePcmStream()
    }

    AsyncFunction("readLivePcmChunk") { (streamId: String) -> [String: Any] in
      return try self.readLivePcmChunk(streamId: streamId)
    }

    AsyncFunction("stopLivePcmStream") { (streamId: String) -> Void in
      return self.stopLivePcmStream(streamId: streamId)
    }

    AsyncFunction("encryptFile") { (inputPath: String, outputPath: String, offsetBytes: Int) -> String in
      return try await self.encryptFile(inputPath: inputPath, outputPath: outputPath, offsetBytes: offsetBytes)
    }
    
    AsyncFunction("encryptBytes") { (data: Data, outputPath: String) -> String in
      return try await self.encryptBytes(data: data, outputPath: outputPath)
    }

    AsyncFunction("getRecordedFiles") { (prefix: String) -> [String: Int] in
      let appSupportDir = try FileManager.default.url(
        for: .applicationSupportDirectory,
        in: .userDomainMask,
        appropriateFor: nil,
        create: true
      )

      return try RecordedFileFinder(directory: appSupportDir).find(prefix: prefix)
    }
  }
  
  private func emitStatusChanged(state: RecorderState, sessionId: String, filePath: String, reason: StopReason? = nil) {
    var eventData: [String: Any] = [
      "state": state.toJsString(),
      "sessionId": sessionId,
      "filePath": filePath
    ]
    if let reason = reason {
      eventData["reason"] = reason.toJsString()
    }
    sendEvent("onRecordingStatusChanged", eventData)
  }

  private func cleanupSession() {
    if let session = currentSession {
      session.cleanup()
    }
    currentSession = nil
    endedLivePcmAbsorber = nil
  }

  /**
   * Checks if recording is currently in progress.
   * - Returns: true if a session exists and is actively recording
   */
  private func isRecording() -> Bool {
    guard let session = currentSession else {
      return false
    }
    return session.recordingTimer.isActive
  }
  
  private func start(sessionId: String) async throws -> String {
    // Validate session ID
    guard !sessionId.isEmpty else {
      throw SecureRecorderError.initializationFailed("Session ID cannot be empty")
    }
    
    // Check if already recording
    if isRecording() {
      throw SecureRecorderError.recordingInProgress
    }
    
    // Check permission
    guard hasPermission() else {
      throw SecureRecorderError.permissionDenied
    }
    
    do {
      // Create output file path
      let fileURL = try createOutputFileURL(sessionId: sessionId)
      
      // Create handler for limit events (async closure)
      let onLimitReached: (StopReason, String, String) async -> Void = { [weak self] reason, sessionId, filePath in
        guard let self = self else { return }
        // Clear session reference (stop() was already called by Session)
        self.currentSession = nil
        self.emitStatusChanged(state: .stopped, sessionId: sessionId, filePath: filePath, reason: reason)
      }
      
      // Create new recording session with handler; the mic is the default
      // capture source, the dev override (when installed) takes its place
      let captureSourceFactory = captureSourceOverride ?? { (_: String) throws -> CaptureSource in
        MicrophoneCaptureSource(record: try self.audioRecorder.start(), audioRecorder: self.audioRecorder)
      }
      let session = sessionFactory.create(
        sessionId: sessionId,
        outputFile: fileURL,
        keyManager: keyManager,
        captureSourceFactory: captureSourceFactory,
        audioConfig: audioConfig,
        onLimitReached: onLimitReached
      )
      session.onVoiceLevel = { [weak self] dbfs in self?.voiceLevelEmitter.emit(levelDbfs: dbfs) }
      
      // Start session
      let filePath = try session.start(keyAlias: keyAlias)
      currentSession = session

      // A live pcm stream opened before the capture wires the fresh session's
      // absorber
      if livePcmStreamId != nil {
        session.livePcmAbsorber.activate()
      }

      emitStatusChanged(state: .recording, sessionId: sessionId, filePath: filePath)
      
      return filePath
    } catch let error as SecureRecorderError {
      cleanupSession()
      throw error
    } catch {
      cleanupSession()
      throw SecureRecorderError.initializationFailed(error.localizedDescription)
    }
  }
  
  private func stop() async throws -> Session.RecordedAudio {
    guard let session = currentSession else {
      throw SecureRecorderError.noRecordingInProgress
    }
    let sessionInfo = session.getInfo()

    do {
      let recordedAudio = try session.stop()
      currentSession = nil
      endedLivePcmAbsorber = session.livePcmAbsorber

      emitStatusChanged(state: .stopped, sessionId: sessionInfo.sessionId, filePath: recordedAudio.filePath, reason: .userStopped)

      return recordedAudio
    } catch let error as SecureRecorderError {
      cleanupSession()
      throw error
    } catch {
      cleanupSession()
      throw SecureRecorderError.stopFailed(error.localizedDescription)
    }
  }
  
  private func pause() async throws -> Session.RecordedAudio {
    guard isRecording() else {
      throw SecureRecorderError.noRecordingInProgress
    }
    let session = currentSession!
    let sessionInfo = session.getInfo()

    do {
      let recordedAudio = try session.pause()
      emitStatusChanged(state: .paused, sessionId: sessionInfo.sessionId, filePath: recordedAudio.filePath)
      return recordedAudio
    } catch let error as SecureRecorderError {
      throw error
    } catch {
      throw SecureRecorderError.stopFailed(error.localizedDescription)
    }
  }
  
  private func resume() async throws -> String {
    guard let session = currentSession else {
      throw SecureRecorderError.noRecordingInProgress
    }
    guard session.recordingTimer.isActive == false else {
      throw SecureRecorderError.recordingInProgress
    }
    let sessionInfo = session.getInfo()

    do {
      let filePath = try session.resume()
      emitStatusChanged(state: .recording, sessionId: sessionInfo.sessionId, filePath: filePath)
      return filePath
    } catch let error as SecureRecorderError {
      throw error
    } catch {
      throw SecureRecorderError.initializationFailed(error.localizedDescription)
    }
  }
  
  private func status() -> [String: Any] {
    guard let session = currentSession else {
      return [
        "state": RecorderState.inactive.toJsString(),
        "sessionId": "",
        "filePath": ""
      ]
    }
    
    let info = session.getInfo()
    // Session exists but not active = paused
    let isPaused = !info.isActive
    let state = RecorderState.fromState(isRecording: info.isActive, isPaused: isPaused, filePath: info.filePath)
    return [
      "state": state.toJsString(),
      "sessionId": info.sessionId,
      "filePath": info.filePath
    ]
  }
  
  private func createOutputFileURL(sessionId: String) throws -> URL {
    let fileManager = FileManager.default
    let appSupportDir = try fileManager.url(
      for: .applicationSupportDirectory,
      in: .userDomainMask,
      appropriateFor: nil,
      create: true
    )
    return appSupportDir.appendingPathComponent("\(sessionId).dat")
  }
  
  /**
   * The audio duration in milliseconds an encrypted recording actually
   * carries, measured by walking its sealed frames without decrypting: a
   * crashed session reports the audio that reached the disk.
   */
  private func measureRecordedAudio(encryptedPath: String) throws -> Int {
    let fileManager = FileManager.default
    guard fileManager.fileExists(atPath: encryptedPath) else {
      throw SecureRecorderError.initializationFailed("Encrypted file not found: \(encryptedPath)")
    }

    guard let reader = FileHandle(forReadingAtPath: encryptedPath) else {
      throw SecureRecorderError.initializationFailed("Encrypted file cannot be opened: \(encryptedPath)")
    }
    defer {
      try? reader.close()
    }

    return RecordedAudioMeasurer.measureDurationMs(of: reader, bytesPerSecond: audioConfig.bytesPerSecond)
  }

  /// Shreds an encrypted recording off the disk: zeroed before unlink, and a
  /// no-op when the file is already gone (the pipeline destroys every path of
  /// an encounter whose whole graph settled completed).
  internal func destroy(encryptedPath: String) throws {
    try FileShredder.shred(fileURL: URL(fileURLWithPath: encryptedPath))
  }

  /**
   * Opens a pull reader on an encrypted audio file: readNextChunk() returns
   * each decrypted block in stream order until the reader is exhausted.
   *
   * @throws SecureRecorderError if the file does not exist
   */
  private func openDecryptedStream(encryptedPath: String) async throws -> String {
    guard FileManager.default.fileExists(atPath: encryptedPath) else {
      throw SecureRecorderError.initializationFailed("Encrypted file not found: \(encryptedPath)")
    }

    let key = try keyManager.getOrCreateKey(alias: keyAlias)
    let readerId = UUID().uuidString
    decryptedStreamReaders[readerId] = StreamDecryptionManager(kek: key, encryptedFile: URL(fileURLWithPath: encryptedPath))

    return readerId
  }

  /**
   * Decrypts and returns the next block for the reader. The last data block
   * may carry isLast=true; the empty terminal block carries isLast=true plus
   * the recovery status ("clean" | "interrupted") and closes the reader.
   *
   * @throws SecureRecorderError if the reader is unknown
   */
  private func readNextChunk(readerId: String) async throws -> [String: Any] {
    guard let streamManager = decryptedStreamReaders[readerId] else {
      throw SecureRecorderError.stopFailed("Unknown decrypted stream reader: \(readerId)")
    }

    let chunk = try streamManager.readNext()
    if let chunk = chunk {
      if chunk.isLast {
        decryptedStreamReaders.removeValue(forKey: readerId)
      }

      return ["data": chunk.data, "isLast": chunk.isLast, "recovery": streamManager.recoveryStatus().toJsString()]
    }

    decryptedStreamReaders.removeValue(forKey: readerId)

    return ["data": Data(), "isLast": true, "recovery": streamManager.recoveryStatus().toJsString()]
  }

  /**
   * Releases the native reader early when the consumer abandons mid-stream.
   */
  private func closeDecryptedStream(readerId: String) async throws {
    if let streamManager = decryptedStreamReaders.removeValue(forKey: readerId) {
      streamManager.close()
    }
  }

  /**
   * Opens the live pcm absorber: activated on the running session's absorber
   * directly, or on the next session's absorber when no capture is running.
   * Idempotent.
   */
  private func startLivePcmStream() -> String {
    if let existing = livePcmStreamId {
      return existing
    }
    let streamId = UUID().uuidString
    livePcmStreamId = streamId
    currentSession?.livePcmAbsorber.activate()

    return streamId
  }

  /**
   * Pulls one queued live pcm item: a capture lot, a gap marker, an idle
   * signal or the ended signal once the session finished and ended.
   */
  private func readLivePcmChunk(streamId: String) throws -> [String: Any] {
    guard streamId == livePcmStreamId else {
      throw SecureRecorderError.initializationFailed("Unknown live pcm stream: \(streamId)")
    }
    let absorber = currentSession?.livePcmAbsorber ?? endedLivePcmAbsorber
    guard let item = absorber?.take() else {
      return ["kind": (absorber?.isEnded() == true) ? "ended" : "idle"]
    }
    if item.isGap {
      return ["kind": "gap", "startSample": item.startSample, "nbSamples": item.nbSamples]
    }

    return ["kind": "samples", "startSample": item.startSample, "data": item.data]
  }

  /**
   * Closes the live pcm stream: the absorber stops queueing and its pending
   * lots go.
   */
  private func stopLivePcmStream(streamId: String) {
    guard streamId == livePcmStreamId else {
      return
    }
    livePcmStreamId = nil
    endedLivePcmAbsorber?.dispose()
    endedLivePcmAbsorber = nil
    currentSession?.livePcmAbsorber.deactivate()
  }

  /**
   * Encrypt an existing file using the same key as recording.
   * Reads input file in chunks and writes encrypted output.
   *
   * @param inputPath Path to the unencrypted input file
   * @param outputPath Path where the encrypted file will be written
   * @param offsetBytes Leading input bytes to skip before encryption (e.g. a WAV RIFF header)
   * @return The output path
   */
  private func encryptFile(inputPath: String, outputPath: String, offsetBytes: Int = 0) async throws -> String {
    let inputURL = URL(fileURLWithPath: inputPath)
    let outputURL = URL(fileURLWithPath: outputPath)

    guard FileManager.default.fileExists(atPath: inputPath) else {
      throw SecureRecorderError.initializationFailed("Input file not found: \(inputPath)")
    }
    let inputSize = (try? FileManager.default.attributesOfItem(atPath: inputPath)[.size] as? NSNumber)?.intValue ?? 0
    if offsetBytes < 0 || offsetBytes >= inputSize {
      throw SecureRecorderError.initializationFailed("Invalid byte offset: \(offsetBytes) (file is \(inputSize) bytes)")
    }

    do {
      let key = try keyManager.getOrCreateKey(alias: keyAlias)
      let encryptionStream = EncryptionStream(kek: key, outputFile: outputURL)

      try encryptionStream.initialize()

      let fileHandle = try FileHandle(forReadingFrom: inputURL)
      defer {
        try? fileHandle.close()
      }
      try fileHandle.seek(toOffset: UInt64(offsetBytes))

      while let chunk = try? fileHandle.read(upToCount: 8192), !chunk.isEmpty {
        try encryptionStream.write(data: chunk)
      }

      try encryptionStream.close()

      return outputPath
    } catch let error as SecureRecorderError {
      throw error
    } catch {
      throw SecureRecorderError.initializationFailed("Failed to encrypt file: \(error.localizedDescription)")
    }
  }
  
  /**
   * Encrypt a byte array using the same key and chunk format
   * used by the recording pipeline.
   *
   * @param data Raw bytes to encrypt
   * @param outputPath Path where the encrypted file will be written
   * @return The output path
   */
  private func encryptBytes(data: Data, outputPath: String) async throws -> String {
    let outputURL = URL(fileURLWithPath: outputPath)

    do {
      let key = try keyManager.getOrCreateKey(alias: keyAlias)
      let encryptionStream = EncryptionStream(kek: key, outputFile: outputURL)

      try encryptionStream.initialize()

      let chunkSize = 16384
      var offset = 0
      while offset < data.count {
        let end = min(offset + chunkSize, data.count)
        let chunk = data.subdata(in: offset..<end)
        try encryptionStream.write(data: chunk)
        offset = end
      }

      try encryptionStream.close()

      return outputPath
    } catch let error as SecureRecorderError {
      throw error
    } catch {
      throw SecureRecorderError.initializationFailed("Failed to encrypt bytes: \(error.localizedDescription)")
    }
  }

  /**
   * Check if microphone recording permission is granted
   * Note: Permission requests are handled via expo-audio in JavaScript
   */
  private func hasPermission() -> Bool {
    return AVAudioSession.sharedInstance().recordPermission == .granted
  }
}
