#if DEBUG
import Foundation

/**
 * The capture contract a synthetic source must carry.
 */
internal struct WavFormat {
  let audioFormat: Int
  let channels: Int
  let sampleRate: UInt64
  let bitsPerSample: Int

  func matchesCaptureFormat() -> Bool {
    return audioFormat == Self.waveFormatPcm &&
      channels == Self.captureChannels &&
      sampleRate == Self.captureSampleRate &&
      bitsPerSample == Self.captureBitsPerSample
  }

  func describe() -> String {
    return "format=\(audioFormat) channels=\(channels) rate=\(sampleRate) bits=\(bitsPerSample)"
  }

  private static let waveFormatPcm = 1
  private static let captureChannels = 1
  private static let captureBitsPerSample = 16
  private static let captureSampleRate: UInt64 = 16_000
}
#endif
