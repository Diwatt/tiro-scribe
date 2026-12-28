package expo.modules.securerecorder

import android.util.Log
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.isActive
import java.io.File

/**
 * Handles audio data processing pipeline for Android
 * 
 * Processes audio data from the sample source, encrypts it, and writes to disk.
 * Checks recording limits (duration and file size) in loop iterations to prevent
 * exceeding memory constraints during streaming decryption.
 * 
 * ANDROID SPECIFICITY:
 * - Coroutine-based loop (process() suspend function)
 * - Actively reads from the sample source in loop (pull-based)
 * - Limit checking in loop iteration
 * - Uses File.length() for file size
 */
internal class Pipeline(
  private val captureSource: CaptureSource,
  private val encryptionStream: EncryptionStreamInterface,
  private val audioConfig: AudioConfig,
  private val outputFile: File,
  private val limiter: LimitRegistryInterface,
  private val recordingTimer: RecordingTimerInterface,
  private val onLimitReached: suspend (StopReason) -> Unit,
  private val onError: (String) -> Unit,
  private val livePcmAbsorber: LivePcmAbsorber,
  private val onVoiceLevel: (Double) -> Unit
) {
  private val voiceLevelMeter: VoiceLevelMeter = VoiceLevelMeter(audioConfig.sampleRate)

  internal suspend fun process() {
    val buffer = ByteArray(audioConfig.bufferSize)
    var iteration = 0

    try {
      while (isRecordingActive()) {
        iteration++
        if (!checkLimits(iteration)) {
          return
        }
        val bytesRead = captureSource.read(buffer, 0, buffer.size)
        if (bytesRead < 0) {
          onError("AudioRecord read error: $bytesRead")
          return
        }
        if (bytesRead > 0 && !handleCapturedAudio(buffer, bytesRead)) {
          return
        }
      }
    } catch (e: Exception) {
      onError("Exception in recording pipeline: ${e.message}")
    }
  }

  private suspend fun isRecordingActive(): Boolean {
    return currentCoroutineContext().isActive && recordingTimer.isActive
  }

  private suspend fun checkLimits(iteration: Int): Boolean {
    val limits = limiter.getLimits()

    val elapsedTime = recordingTimer.getElapsedTime()
    if (isLimitExceeded<Limit.Duration>(limits, elapsedTime)) {
      Log.d("SecureRecorder", "Pipeline limit reached after $iteration iterations, elapsed=$elapsedTime")
      return false
    }

    val fileSize = outputFile.length()
    if (isLimitExceeded<Limit.FileSize>(limits, fileSize)) {
      Log.d("SecureRecorder", "Pipeline file size limit reached after $iteration iterations, size=$fileSize")
      return false
    }

    return true
  }

  private fun handleCapturedAudio(buffer: ByteArray, bytesRead: Int): Boolean {
    val dataToWrite = buffer.copyOfRange(0, bytesRead)
    // The absorber sees the plaintext before the sealed write and never
    // blocks it: a lagging consumer only marks gaps on its own copy.
    livePcmAbsorber.absorb(dataToWrite)
    // Only the level number leaves the meter: samples stay in the loop.
    voiceLevelMeter.measure(buffer, bytesRead, onVoiceLevel)

    return try {
      encryptionStream.write(dataToWrite)
      true
    } catch (e: Exception) {
      onError("Error encrypting audio data: ${e.message}")
      false
    }
  }
  
  private suspend inline fun <reified T : Limit> isLimitExceeded(limits: List<Limit>, value: Long): Boolean {
    val limit = limits.firstOrNull { it is T }
    if (limit != null && limit.isExceeded(value)) {
      onLimitReached(limit.reason)
      return true
    }
    return false
  }
}
