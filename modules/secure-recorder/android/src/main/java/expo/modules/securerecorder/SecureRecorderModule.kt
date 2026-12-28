package expo.modules.securerecorder

import android.Manifest
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.securerecorder.exception.*
import expo.modules.securerecorder.synthetic.SyntheticMicrophoneInstaller
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Expo module for SecureRecorder on Android
 *
 * Thin wrapper that delegates to Session. Provides Expo module interface for
 * starting/stopping recordings, checking permissions, and decrypting audio files.
 * Manages session lifecycle and emits status change events.
 *
 * ISOMORPHIC: Matches iOS SecureRecorderModule exactly
 * - Both: startRecording, stopRecording, pauseRecording, resumeRecording, getStatus
 * - Both: Emits onRecordingStatusChanged with state, sessionId, filePath
 *
 * ANDROID SPECIFICITY:
 * - Synchronous methods (Kotlin, wrapped in AsyncFunction by Expo)
 * - Uses Context.filesDir for file storage
 * - Permission check via ContextCompat.checkSelfPermission
 * - Exception classes with code property
 * - KeyManager requires Context parameter (needed for AndroidKeyStore)
 *
 * ERROR CODE MAPPING (to TypeScript SecureRecorderError.code):
 * - RecordingInProgressException → "RECORDING_IN_PROGRESS"
 * - NoRecordingException → "NO_RECORDING_IN_PROGRESS"
 * - PermissionDeniedException → "PERMISSION_DENIED"
 * - InitializationException → "INITIALIZATION_FAILED"
 * - KeyStoreException → "KEYCHAIN_ERROR"
 *
 * All exceptions include code property that Expo framework converts to JavaScript {code, message} objects.
 */
class SecureRecorderModule(
  // SAFETY: test seam - production resolves the react context from appContext (Expo)
  private val injectedContext: Context? = null,
  internal val keyManagerFactory: (Context) -> KeyManagerInterface = { context -> KeyManager(context) },
  internal val audioRecorderFactory: (AudioConfig) -> AudioRecorder = { audioConfig -> AudioRecorder(audioConfig) },
  internal val audioConfigFactory: () -> AudioConfig = { AudioConfig() }
) : Module() {
  private val context: Context
    get() = injectedContext
      ?: (appContext.reactContext ?: throw IllegalStateException("ReactContext not available"))
  private val audioConfig: AudioConfig by lazy { audioConfigFactory() }
  private val keyManager: KeyManagerInterface by lazy { keyManagerFactory(context) }
  private val audioRecorder: AudioRecorder by lazy { audioRecorderFactory(audioConfig) }
  private var currentSession: SessionInterface? = null

  // Dev-only branch point: written by SyntheticMicrophoneInstaller only, read
  // by start() so a dev build replays a WAV file through the exact production
  // session. The gates refuse to wire it on a non-debuggable app.
  internal var captureSourceOverride: ((String) -> CaptureSource)? = null

  private val voiceLevelEmitter = VoiceLevelEmitter { levelDbfs ->
    sendEvent("onVoiceLevelChanged", mapOf("levelDbfs" to levelDbfs))
  }

  internal var sessionFactory: SessionFactory = SessionFactory { sessionId, outputFile, keyManager, captureSourceFactory, audioConfig, onLimitReached ->
    Session(
      sessionId = sessionId,
      outputFile = outputFile,
      keyManager = keyManager,
      captureSourceFactory = captureSourceFactory,
      audioConfig = audioConfig,
      onLimitReached = onLimitReached
    )
  }

  // v2 alias: the key parameters changed (no device-lock requirement), and
  // AndroidKeyStore freezes them at creation time.
  private val keyAlias = "secure_recorder_kek_v2"
  private val decryptedStreamReaders = ConcurrentHashMap<String, StreamDecryptionManager>()

  /** The open live pcm stream, when the consumer opened one: opened before a
   * capture it wires the next session's absorber, opened mid-capture it
   * activates the running session's absorber directly. */
  private var livePcmStreamId: String? = null

  /** The absorber of the last ended session, kept readable so the consumer
   * pulls its pending lots through after stop() cleared currentSession. */
  private var endedLivePcmAbsorber: LivePcmAbsorber? = null

  override fun definition() = ModuleDefinition {
    Name("SecureRecorder")

    Events("onRecordingStatusChanged", "onVoiceLevelChanged")

    OnCreate {
      voiceLevelEmitter.startObserving(context)
    }

    OnDestroy {
      voiceLevelEmitter.stopObserving()
    }

    AsyncFunction("start") { sessionId: String ->
      start(sessionId)
    }

    AsyncFunction("stop") {
      val recordedAudio = stop()
      mapOf(
        "filePath" to recordedAudio.filePath,
        "measuredDurationMs" to recordedAudio.measuredDurationMs,
      )
    }

    AsyncFunction("pause") {
      val recordedAudio = pause()
      mapOf(
        "filePath" to recordedAudio.filePath,
        "measuredDurationMs" to recordedAudio.measuredDurationMs,
      )
    }

    AsyncFunction("resume") {
      resume()
    }

    AsyncFunction("getStatus") {
      status()
    }

    AsyncFunction("hasPermission") {
      hasPermission()
    }

    AsyncFunction("installSyntheticMicrophone") { wavPath: String, playbackSpeed: Double ->
      installSyntheticMicrophone(wavPath, playbackSpeed)
    }

    AsyncFunction("uninstallSyntheticMicrophone") {
      uninstallSyntheticMicrophone()
    }

    AsyncFunction("waitForSyntheticExhaustion").Coroutine<Unit> {
      waitForSyntheticExhaustion()
    }

    AsyncFunction("measureRecordedAudio") { encryptedPath: String ->
      measureRecordedAudio(encryptedPath)
    }

    AsyncFunction("destroy") { encryptedPath: String ->
      destroy(encryptedPath)
    }

    AsyncFunction("openDecryptedStream") { encryptedPath: String ->
      openDecryptedStream(encryptedPath)
    }

    AsyncFunction("readNextChunk") { readerId: String ->
      readNextChunk(readerId)
    }

    AsyncFunction("closeDecryptedStream") { readerId: String ->
      closeDecryptedStream(readerId)
    }

    AsyncFunction("startLivePcmStream") {
      startLivePcmStream()
    }

    AsyncFunction("readLivePcmChunk") { streamId: String ->
      readLivePcmChunk(streamId)
    }

    AsyncFunction("stopLivePcmStream") { streamId: String ->
      stopLivePcmStream(streamId)
    }

    AsyncFunction("encryptFile") { inputPath: String, outputPath: String, offsetBytes: Int ->
      encryptFile(inputPath, outputPath, offsetBytes)
    }

    AsyncFunction("encryptBytes") { data: ByteArray, outputPath: String ->
      encryptBytes(data, outputPath)
    }

    AsyncFunction("getRecordedFiles") { prefix: String ->
      RecordedFileFinder(context.filesDir).find(prefix)
    }
  }

  private fun emitStatusChanged(state: RecorderState, sessionId: String?, filePath: String?, reason: StopReason? = null) {
    val eventData = mutableMapOf<String, Any?>(
      "state" to state.toJsString(),
      "sessionId" to sessionId,
      "filePath" to filePath
    )
    reason?.let { eventData["reason"] = it.toJsString() }
    sendEvent("onRecordingStatusChanged", eventData)
  }

  private fun cleanupSession() {
    currentSession?.cleanup()
    currentSession = null
    endedLivePcmAbsorber = null
  }

  /**
   * Checks if recording is currently in progress.
   * @return true if a session exists and is actively recording
   */
  private fun isRecording(): Boolean {
    val session = currentSession ?: return false
    return session.recordingTimer.isActive
  }

  internal fun start(sessionId: String): String {
    // Validate session ID
    if (sessionId.isBlank()) {
      throw InitializationException("Session ID cannot be empty")
    }

    // Check if already recording
    if (isRecording()) {
      throw RecordingInProgressException()
    }

    // Check permission
    if (!hasPermission()) {
      throw PermissionDeniedException()
    }

    try {
      // Create output file path
      val outputFile = createOutputFile(sessionId)

      // Create handler for limit events (suspend function)
      val onLimitReached: suspend (StopReason, String, String) -> Unit = { reason, sessionId, filePath ->
        // Clear session reference (stop() was already called by Session)
        currentSession = null
        emitStatusChanged(RecorderState.STOPPED, sessionId, filePath, reason)
      }

      // Create new recording session with handler; the mic is the default
      // capture source, the dev override (when installed) takes its place
      val captureSourceFactory = captureSourceOverride ?: { sessionId: String ->
        MicrophoneCaptureSource(audioRecorder.start(), audioRecorder)
      }
      val session = sessionFactory.create(
        sessionId = sessionId,
        outputFile = outputFile,
        keyManager = keyManager,
        captureSourceFactory = captureSourceFactory,
        audioConfig = audioConfig,
        onLimitReached = onLimitReached
      )
      session.onVoiceLevel = { dbfs -> voiceLevelEmitter.emit(dbfs) }

      // Start session
      val filePath = session.start(keyAlias)
      currentSession = session

      // A live pcm stream opened before the capture wires the fresh session's
      // absorber
      if (livePcmStreamId != null) {
        session.livePcmAbsorber.activate()
      }

      emitStatusChanged(RecorderState.RECORDING, sessionId, filePath)

      return filePath
    } catch (e: SecureRecorderException) {
      cleanupSession()
      throw e
    } catch (e: Exception) {
      cleanupSession()
      throw InitializationException("Failed to start recording: ${e.message}", e)
    }
  }

  internal fun stop(): Session.RecordedAudio {
    val session = currentSession ?: throw NoRecordingException()
    val sessionInfo = session.getInfo()

    try {
      val recordedAudio = session.stop()
      currentSession = null
      endedLivePcmAbsorber = session.livePcmAbsorber

      emitStatusChanged(RecorderState.STOPPED, sessionInfo.sessionId, recordedAudio.filePath, StopReason.USER_STOPPED)

      return recordedAudio
    } catch (e: SecureRecorderException) {
      cleanupSession()
      throw e
    } catch (e: Exception) {
      cleanupSession()
      throw InitializationException("Failed to stop recording: ${e.message}", e)
    }
  }

  internal fun pause(): Session.RecordedAudio {
    if (!isRecording()) {
      throw NoRecordingException()
    }
    val session = currentSession!!
    val sessionInfo = session.getInfo()

    return try {
      val recordedAudio = session.pause()
      emitStatusChanged(RecorderState.PAUSED, sessionInfo.sessionId, recordedAudio.filePath)
      recordedAudio
    } catch (e: SecureRecorderException) {
      throw e
    } catch (e: Exception) {
      throw InitializationException("Failed to pause recording: ${e.message}", e)
    }
  }

  internal fun resume(): String {
    val session = currentSession ?: throw NoRecordingException()
    if (session.recordingTimer.isActive) {
      throw RecordingInProgressException()
    }
    val sessionInfo = session.getInfo()

    return try {
      val filePath = session.resume()
      emitStatusChanged(RecorderState.RECORDING, sessionInfo.sessionId, filePath)
      filePath
    } catch (e: SecureRecorderException) {
      throw e
    } catch (e: Exception) {
      throw InitializationException("Failed to resume recording: ${e.message}", e)
    }
  }

  internal fun status(): Map<String, Any?> {
    val session = currentSession ?: return mapOf(
      "state" to RecorderState.INACTIVE.toJsString(),
      "sessionId" to null,
      "filePath" to null
    )

    val info = session.getInfo()
    // Session exists but not active = paused
    val isPaused = !info.isActive
    val state = RecorderState.fromState(isRecording = info.isActive, isPaused = isPaused, filePath = info.filePath)
    return mapOf(
      "state" to state.toJsString(),
      "sessionId" to info.sessionId,
      "filePath" to info.filePath
    )
  }

  internal fun createOutputFile(sessionId: String): File {
    val filesDir = context.filesDir
    return File(filesDir, "$sessionId.dat")
  }

  /**
   * Opens a pull reader on an encrypted audio file: readNextChunk() returns
   * each decrypted block in stream order until the reader is exhausted.
   */
  private fun openDecryptedStream(encryptedPath: String): String {
    val encryptedFile = File(encryptedPath)
    if (!encryptedFile.exists()) {
      throw InitializationException("Encrypted file not found: $encryptedPath")
    }

    val secretKey = keyManager.getOrCreateKey(keyAlias)
    val readerId = UUID.randomUUID().toString()
    decryptedStreamReaders[readerId] = StreamDecryptionManager(secretKey, encryptedFile)

    return readerId
  }

  /**
   * Decrypts and returns the next block for the reader. The last data block
   * may carry isLast=true; the empty terminal block carries isLast=true plus
   * the recovery status ("clean" | "interrupted") and closes the reader.
   */
  private fun readNextChunk(readerId: String): Map<String, Any?> {
    val streamManager = decryptedStreamReaders[readerId]
      ?: throw IllegalStateException("Unknown decrypted stream reader: $readerId")

    val chunk = streamManager.readNext()
    if (chunk == null) {
      decryptedStreamReaders.remove(readerId)

      return mapOf(
        "data" to ByteArray(0),
        "isLast" to true,
        "recovery" to streamManager.recoveryStatus().toJsString(),
      )
    }

    if (chunk.isLast) {
      decryptedStreamReaders.remove(readerId)
    }

    return mapOf(
      "data" to chunk.data,
      "isLast" to chunk.isLast,
      "recovery" to streamManager.recoveryStatus().toJsString(),
    )
  }

  /**
   * Releases the native reader early when the consumer abandons mid-stream.
   */
  private fun closeDecryptedStream(readerId: String) {
    decryptedStreamReaders.remove(readerId)?.close()
  }

  /**
   * Opens the live pcm absorber: activated on the running session's absorber
   * directly, or on the next session's absorber when no capture is running.
   * Idempotent.
   */
  private fun startLivePcmStream(): String {
    val existing = livePcmStreamId
    if (existing != null) {
      return existing
    }
    val streamId = UUID.randomUUID().toString()
    livePcmStreamId = streamId
    currentSession?.livePcmAbsorber?.activate()

    return streamId
  }

  /**
   * Pulls one queued live pcm item: a capture lot, a gap marker, an idle
   * signal or the ended signal once the session finished and ended.
   */
  private fun readLivePcmChunk(streamId: String): Map<String, Any?> {
    if (streamId != livePcmStreamId) {
      throw IllegalStateException("Unknown live pcm stream: $streamId")
    }
    val absorber = currentSession?.livePcmAbsorber ?: endedLivePcmAbsorber
    val item = absorber?.take()
    if (item == null) {
      return mapOf("kind" to if (absorber?.isEnded() == true) "ended" else "idle")
    }
    if (item.isGap) {
      return mapOf(
        "kind" to "gap",
        "startSample" to item.startSample,
        "nbSamples" to item.nbSamples,
      )
    }

    return mapOf(
      "kind" to "samples",
      "startSample" to item.startSample,
      "data" to item.data,
    )
  }

  /**
   * Closes the live pcm stream: the absorber stops queueing and its pending
   * lots go.
   */
  private fun stopLivePcmStream(streamId: String) {
    if (streamId != livePcmStreamId) {
      return
    }
    livePcmStreamId = null
    endedLivePcmAbsorber?.dispose()
    endedLivePcmAbsorber = null
    currentSession?.livePcmAbsorber?.deactivate()
  }

  /**
   * Encrypt an existing file using the same AES-256-GCM key used for recording.
   *
   * Reads the input file in chunks and writes encrypted chunks to the output path.
   *
   * @param inputPath Absolute path to the plaintext file
   * @param outputPath Absolute path where the encrypted file will be written
   * @param offsetBytes Leading input bytes to skip before encryption (e.g. a WAV RIFF header)
   * @return The output path
   * @throws InitializationException if input file is missing, the offset is invalid or encryption fails
   */
  internal fun encryptFile(inputPath: String, outputPath: String, offsetBytes: Int = 0): String {
    val inputFile = File(inputPath)

    if (!inputFile.exists()) {
      throw InitializationException("Input file not found: $inputPath")
    }
    if (offsetBytes < 0 || offsetBytes.toLong() >= inputFile.length()) {
      throw InitializationException("Invalid byte offset: $offsetBytes (file is ${inputFile.length()} bytes)")
    }

    try {
      val secretKey = keyManager.getOrCreateKey(keyAlias)
      val outputFile = File(outputPath)
      val encryptionStream = EncryptionStream(secretKey, outputFile)

      encryptionStream.initialize()

      FileInputStream(inputFile).use { inputStream ->
        skipBytes(inputStream, offsetBytes.toLong())
        val buffer = ByteArray(16384)
        var bytesRead: Int

        while (inputStream.read(buffer).also { bytesRead = it } != -1) {
          if (bytesRead == buffer.size) {
            encryptionStream.write(buffer)
          } else {
            encryptionStream.write(buffer.copyOfRange(0, bytesRead))
          }
        }
      }

      encryptionStream.close()

      return outputPath
    } catch (e: SecureRecorderException) {
      throw e
    } catch (e: Exception) {
      throw InitializationException("Failed to encrypt file: ${e.message}", e)
    }
  }

  /** Skips exactly the requested byte count; FileInputStream.skip may advance less per call. */
  private fun skipBytes(inputStream: FileInputStream, byteCount: Long) {
    var skipped = 0L
    while (skipped < byteCount) {
      val step = inputStream.skip(byteCount - skipped)
      if (step <= 0) {
        throw InitializationException("Failed to skip $byteCount bytes before encryption")
      }
      skipped += step
    }
  }

  /** The audio duration in milliseconds an encrypted recording actually
   * carries, measured by walking its sealed frames without decrypting: a
   * crashed session reports the audio that reached the disk. */
  internal fun measureRecordedAudio(encryptedPath: String): Long {
    val encryptedFile = File(encryptedPath)
    if (!encryptedFile.exists()) {
      throw InitializationException("Encrypted file not found: $encryptedPath")
    }

    RandomAccessFile(encryptedFile, "r").use { reader ->
      return RecordedAudioMeasurer.measureDurationMs(reader, audioConfig.bytesPerSecond)
    }
  }

  /** Shreds an encrypted recording off the disk: zeroed before unlink, and a
   * no-op when the file is already gone (the pipeline destroys every path of
   * an encounter whose whole graph settled completed). */
  internal fun destroy(encryptedPath: String) {
    FileShredder.shred(File(encryptedPath))
  }

  /**
   * Encrypt a byte array using the same AES-256-GCM key and chunk format
   * used by the recording pipeline.
   *
   * @param data Raw bytes to encrypt
   * @param outputPath Absolute path where the encrypted file will be written
   * @return The output path
   * @throws InitializationException if encryption fails
   */
  internal fun encryptBytes(data: ByteArray, outputPath: String): String {
    try {
      val secretKey = keyManager.getOrCreateKey(keyAlias)
      val outputFile = File(outputPath)
      val encryptionStream = EncryptionStream(secretKey, outputFile)

      encryptionStream.initialize()

      val chunkSize = 16384
      var offset = 0
      while (offset < data.size) {
        val end = minOf(offset + chunkSize, data.size)
        encryptionStream.write(data.copyOfRange(offset, end))
        offset = end
      }

      encryptionStream.close()

      return outputPath
    } catch (e: SecureRecorderException) {
      throw e
    } catch (e: Exception) {
      throw InitializationException("Failed to encrypt bytes: ${e.message}", e)
    }
  }

  /** True when the app runs with the debuggable flag: the synthetic capture
   * refuses a release app. */
  internal fun isAppDebuggable(): Boolean {
    return (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
  }

  /** DEV ONLY: feeds the capture from a WAV replay instead of the microphone.
   * First of the two independent gates: refuses a non-debuggable app. */
  internal fun installSyntheticMicrophone(wavPath: String, playbackSpeed: Double) {
    if (!isAppDebuggable()) {
      throw InitializationException("Synthetic microphone is only compiled into development builds")
    }
    SyntheticMicrophoneInstaller.install(this, wavPath, playbackSpeed)
  }

  /** DEV ONLY: restores the microphone; a silent no-op on a non-debuggable app
   * (isomorphic with the iOS release path). */
  internal fun uninstallSyntheticMicrophone() {
    if (isAppDebuggable()) {
      SyntheticMicrophoneInstaller.uninstall(this)
    }
  }

  /** DEV ONLY: suspends until the installed replay exhausts its file. Same
   * gate as the install: refuses a non-debuggable app. */
  internal suspend fun waitForSyntheticExhaustion() {
    if (!isAppDebuggable()) {
      throw InitializationException("Synthetic microphone is only compiled into development builds")
    }
    SyntheticMicrophoneInstaller.waitForExhaustion()
  }

  /**
   * Check if RECORD_AUDIO permission is granted
   * Note: Permission requests are handled via expo-audio in JavaScript
   */
  internal fun hasPermission(): Boolean {
    return ContextCompat.checkSelfPermission(
      context,
      Manifest.permission.RECORD_AUDIO
    ) == PackageManager.PERMISSION_GRANTED
  }
}
