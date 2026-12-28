import Foundation

/**
 * VoiceLevelMeter - measures the loudness of the captured PCM16LE stream: it
 * accumulates samples into windows of about 33 ms and reports each window RMS
 * in dBFS, about emitHz times per second. Only the level number leaves the
 * class: no sample is exposed, stored or logged. Isomorphic with Android.
 */
internal final class VoiceLevelMeter {
  internal static let bytesPerSample = 2
  internal static let defaultSampleRate = 16000
  internal static let emitHz = 30
  internal static let dbfsFloor = -100.0
  internal static let pcm16FullScale = 32768.0

  private let samplesPerWindow: Int
  private var windowSampleCount = 0
  private var windowSumOfSquares = 0.0

  internal init(sampleRate: Int = VoiceLevelMeter.defaultSampleRate) {
    self.samplesPerWindow = max(1, sampleRate / VoiceLevelMeter.emitHz)
  }

  /// Converts a normalized linear RMS amplitude (0..1) to dBFS, clamped to dbfsFloor.
  internal static func convertRmsToDbfs(_ rms: Double) -> Double {
    if rms <= 0.0 {
      return VoiceLevelMeter.dbfsFloor
    }
    return max(VoiceLevelMeter.dbfsFloor, 20.0 * log10(rms))
  }

  /// Feeds count PCM16LE bytes and calls onLevelDbfs once per completed window.
  internal func measure(_ buffer: UnsafePointer<UInt8>, count: Int, onLevelDbfs: (Double) -> Void) {
    let usableByteCount = count - (count % VoiceLevelMeter.bytesPerSample)
    var index = 0
    while index < usableByteCount {
      accumulateSample(readNormalizedSample(buffer, byteIndex: index))
      index += VoiceLevelMeter.bytesPerSample
      completeWindowIfReady(onLevelDbfs: onLevelDbfs)
    }
  }

  /// Drops the partial window so the next measurement starts from zero.
  internal func reset() {
    resetWindow()
  }

  private func readNormalizedSample(_ buffer: UnsafePointer<UInt8>, byteIndex: Int) -> Double {
    let low = UInt16(buffer[byteIndex])
    let high = UInt16(buffer[byteIndex + 1]) << 8

    return Double(Int16(bitPattern: low | high)) / VoiceLevelMeter.pcm16FullScale
  }

  private func accumulateSample(_ sample: Double) {
    windowSumOfSquares += sample * sample
    windowSampleCount += 1
  }

  private func completeWindowIfReady(onLevelDbfs: (Double) -> Void) {
    if windowSampleCount < samplesPerWindow {
      return
    }
    let rms = sqrt(windowSumOfSquares / Double(windowSampleCount))
    onLevelDbfs(VoiceLevelMeter.convertRmsToDbfs(rms))
    resetWindow()
  }

  private func resetWindow() {
    windowSampleCount = 0
    windowSumOfSquares = 0.0
  }
}
