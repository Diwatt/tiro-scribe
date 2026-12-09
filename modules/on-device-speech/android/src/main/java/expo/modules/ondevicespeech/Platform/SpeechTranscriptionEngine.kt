package expo.modules.ondevicespeech.Platform

import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.SpeechRecognizer
import expo.modules.ondevicespeech.Platform.Value.WavPcmFormat
import expo.modules.ondevicespeech.SpeechEventReceiver
import expo.modules.ondevicespeech.SpeechException
import expo.modules.ondevicespeech.SpeechResultEmitter
import expo.modules.ondevicespeech.Value.SpeechErrorCode
import expo.modules.ondevicespeech.Value.TranscriptionOptions
import java.io.File

/** Android transcription engine: the adapter that orchestrates the on-device
 * SpeechRecognizer behind the shared session contract. The recognizer reads
 * the WAV PCM from a pipe; the pipe, the intent, the listener, the PCM writer
 * and the result emitter each live in their own class. */
internal class SpeechTranscriptionEngine(
  private val context: Context,
  private val mainThread: SpeechMainThread = SpeechMainThread(),
  private val intents: SpeechRecognitionIntent = SpeechRecognitionIntent(),
) {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var audioEnded = false
  private var hasEnded = false
  private var onFinished: (() -> Unit)? = null
  private var pcmWriter: SpeechPcmWriter? = null
  private var pipe: SpeechAudioPipe? = null
  private var recognizer: SpeechRecognizer? = null
  private var streamWriter: SpeechStreamWriter? = null

  internal fun isRunning(): Boolean = recognizer != null && !hasEnded

  /** @throws {SpeechException} UNSUPPORTED_DEVICE / UNSUPPORTED_FILE before
   * touching the pipe, then ENGINE_FAILED when the recognizer cannot start. */
  internal suspend fun start(
    filePath: String,
    locale: String,
    options: TranscriptionOptions,
    eventHandler: SpeechEventReceiver,
    onFinished: () -> Unit,
  ) {
    assertRecognizerAvailable()
    val audioBytes = getAudioBytesOf(filePath)
    val format = WavPcmFormat.readFrom(audioBytes)
    val listener = SpeechRecognitionListener(
      SpeechResultEmitter(eventHandler),
      eventHandler,
      { audioEnded },
      ::finish,
    )
    this.onFinished = onFinished
    hasEnded = false
    audioEnded = false
    val createdPipe = SpeechAudioPipe.create()
    pipe = createdPipe
    startRecognizer(locale, options, createdPipe.readSide, listener)
    startFeed(createdPipe.writeSide, audioBytes, format, options)
  }

  internal suspend fun startStream(
    locale: String,
    options: TranscriptionOptions,
    eventHandler: SpeechEventReceiver,
    onFinished: () -> Unit,
  ) {
    assertRecognizerAvailable()
    val listener = SpeechRecognitionListener(
      SpeechResultEmitter(eventHandler),
      eventHandler,
      { audioEnded },
      ::finish,
    )
    this.onFinished = onFinished
    hasEnded = false
    audioEnded = false
    val createdPipe = SpeechAudioPipe.create()
    pipe = createdPipe
    startRecognizer(locale, options, createdPipe.readSide, listener)
    streamWriter = SpeechStreamWriter(
      ParcelFileDescriptor.AutoCloseOutputStream(createdPipe.writeSide),
      ::onAudioExhausted,
    )
  }

  /** @throws {SpeechException} FEED_FAILED when no stream run is open. */
  internal fun pushPcm(bytes: ByteArray) {
    streamWriter?.write(bytes)
  }

  /** Closes the stream input: the engine sees the end of audio and finalizes. */
  internal fun finishStream() {
    streamWriter?.close()
    streamWriter = null
  }

  internal fun stop() {
    finish()
  }

  private fun assertRecognizerAvailable() {
    if (Build.VERSION.SDK_INT < SpeechRecognitionIntent.INJECTION_MIN_API) {
      throw SpeechException("On-device audio injection needs Android 13 (API 33)", SpeechErrorCode.UnsupportedDevice)
    }
    if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
      throw SpeechException("The on-device recognizer is not available on this device", SpeechErrorCode.UnsupportedDevice)
    }
  }

  private fun finish() {
    if (hasEnded) {
      return
    }
    hasEnded = true
    pcmWriter?.stop()
    pcmWriter = null
    streamWriter?.close()
    streamWriter = null
    mainHandler.post {
      recognizer?.stopListening()
      recognizer?.destroy()
      recognizer = null
    }
    pipe?.close()
    pipe = null
    onFinished?.invoke()
  }

  /** @throws {SpeechException} UNSUPPORTED_FILE when the fixture cannot be
   * read, mirroring the iOS engine. */
  private fun getAudioBytesOf(filePath: String): ByteArray =
    try {
      File(filePath).readBytes()
    } catch (error: Exception) {
      throw SpeechException("The audio file could not be read", SpeechErrorCode.UnsupportedFile)
    }

  private fun onAudioExhausted() {
    audioEnded = true
    if (hasEnded) {
      return
    }
    // a silent stream may end without a final onResults: the grace closes the session
    mainHandler.postDelayed({ if (!hasEnded) finish() }, FEED_END_GRACE_MS)
  }

  private fun startFeed(
    audioSource: ParcelFileDescriptor,
    audioBytes: ByteArray,
    format: WavPcmFormat,
    options: TranscriptionOptions,
  ) {
    val createdWriter = SpeechPcmWriter(audioSource, audioBytes, format, options.pacedRealTime, ::onAudioExhausted)
    pcmWriter = createdWriter
    createdWriter.start()
  }

  private suspend fun startRecognizer(
    locale: String,
    options: TranscriptionOptions,
    audioSource: ParcelFileDescriptor,
    listener: SpeechRecognitionListener,
  ) {
    try {
      mainThread.await {
        val created = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
        recognizer = created
        created.setRecognitionListener(listener)
        created.startListening(intents.getIntentOf(locale, options, audioSource))
      }
    } catch (error: Throwable) {
      recognizer?.let { created -> mainThread.destroy(created) }
      recognizer = null
      pipe?.close()
      pipe = null
      throw SpeechException(error.message ?: "The recognizer could not start", SpeechErrorCode.EngineFailed)
    }
  }

  companion object {
    internal const val FEED_END_GRACE_MS = 10_000L
  }
}
