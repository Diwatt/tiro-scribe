import Foundation
import AVFoundation

/**
 * Handles audio data processing pipeline for iOS/iPadOS
 * 
 * Processes audio data from the capture source, encrypts it, and writes to disk.
 * Checks recording limits (duration and file size) in loop iterations to prevent
 * exceeding memory constraints during streaming decryption.
 * 
 * ISOMORPHIC: Matches Android Pipeline architecture
 * - Loop-based processing (process() function)
 * - Actively reads from the capture source in loop (pull-based)
 * - Limit checking in loop iteration
 * - Uses FileManager.attributesOfItem[.size] for file size
 */
class Pipeline {
  private let captureSource: CaptureSource
  private let encryptionStream: EncryptionStreamProtocol
  private let audioConfig: AudioConfig
  private let outputFile: URL
  private let limiter: LimitRegistryProtocol
  private let recordingTimer: RecordingTimerProtocol
  private let onLimitReached: (StopReason) -> Void
  private let onError: (String) -> Void
  private let livePcmAbsorber: LivePcmAbsorber
  private let onVoiceLevel: (Double) -> Void
  private let voiceLevelMeter: VoiceLevelMeter
  
  internal init(
    captureSource: CaptureSource,
    encryptionStream: EncryptionStreamProtocol,
    audioConfig: AudioConfig,
    outputFile: URL,
    limiter: LimitRegistryProtocol,
    recordingTimer: RecordingTimerProtocol,
    onLimitReached: @escaping (StopReason) -> Void,
    onError: @escaping (String) -> Void,
    livePcmAbsorber: LivePcmAbsorber,
    onVoiceLevel: @escaping (Double) -> Void
  ) {
    self.captureSource = captureSource
    self.encryptionStream = encryptionStream
    self.audioConfig = audioConfig
    self.outputFile = outputFile
    self.limiter = limiter
    self.recordingTimer = recordingTimer
    self.onLimitReached = onLimitReached
    self.onError = onError
    self.livePcmAbsorber = livePcmAbsorber
    self.onVoiceLevel = onVoiceLevel
    self.voiceLevelMeter = VoiceLevelMeter(sampleRate: Int(audioConfig.sampleRate))
  }
  
  /**
   * Process audio data in loop (isomorphic with Android Pipeline.process())
   * 
   * Reads from AudioRecord in a loop, encrypts data, and writes to disk.
   * Checks limits on each iteration and stops when limit is reached or error occurs.
   */
  internal func process() {
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: audioConfig.bufferSize)
    defer { buffer.deallocate() }

    var iteration = 0

    while isRecordingActive() {
      iteration += 1
      if !checkLimits(iteration: iteration) {
        return
      }
      let bytesRead = captureSource.read(buffer, offset: 0, size: audioConfig.bufferSize)
      if bytesRead < 0 {
        onError("AudioRecord read error: \(bytesRead)")
        return
      }
      if bytesRead > 0 && !handleCapturedAudio(buffer, bytesRead: bytesRead) {
        return
      }
      // bytesRead == 0 means no data available (non-blocking), continue loop
    }
  }

  private func isRecordingActive() -> Bool {
    return recordingTimer.isActive && !Task.isCancelled
  }

  private func checkLimits(iteration: Int) -> Bool {
    let limits = limiter.getLimits()

    let elapsedTime = recordingTimer.getElapsedTime()
    if isLimitExceeded(limits: limits, isType: { if case .duration = $0 { return true }; return false }, value: elapsedTime) {
      print("[SecureRecorder][Pipeline] limit reached after \(iteration) iterations, elapsed=\(elapsedTime)ms")
      return false
    }

    if let fileSize = try? FileManager.default.attributesOfItem(atPath: outputFile.path)[.size] as? Int64 {
      if isLimitExceeded(limits: limits, isType: { if case .fileSize = $0 { return true }; return false }, value: fileSize) {
        print("[SecureRecorder][Pipeline] file size limit reached after \(iteration) iterations, size=\(fileSize)")
        return false
      }
    }

    return true
  }

  private func handleCapturedAudio(_ buffer: UnsafeMutablePointer<UInt8>, bytesRead: Int) -> Bool {
    let dataToWrite = Data(bytes: buffer, count: bytesRead)
    // The absorber sees the plaintext before the sealed write and never
    // blocks it: a lagging consumer only marks gaps on its own copy.
    livePcmAbsorber.absorb(bytes: dataToWrite)
    // Only the level number leaves the meter: samples stay in the loop.
    voiceLevelMeter.measure(buffer, count: bytesRead, onLevelDbfs: onVoiceLevel)

    do {
      try encryptionStream.write(data: dataToWrite)
      return true
    } catch {
      onError("Error encrypting audio data: \(error.localizedDescription)")
      return false
    }
  }
  
  private func isLimitExceeded(limits: [Limit], isType: (Limit) -> Bool, value: Int64) -> Bool {
    guard let limit = limits.first(where: isType), limit.isExceeded(value: value) else {
      return false
    }
    onLimitReached(limit.reason)
    return true
  }
}
