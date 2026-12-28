import XCTest
import Foundation
@testable import SecureRecorder

/**
 * Unit tests for VoiceLevelMeter (iOS/iPadOS): RMS to dBFS, digital silence,
 * full scale and the ~30 Hz emission cadence, splitting buffers unchanged.
 * Isomorphic with Android VoiceLevelMeterTest.
 */
final class VoiceLevelMeterTests: XCTestCase {

  func testDigitalSilenceReportsTheFloor() {
    let meter = VoiceLevelMeter()
    let levels = runMeter(meter, buffer: [UInt8](repeating: 0, count: 1066))

    XCTAssertEqual(1, levels.count)
    XCTAssertEqual(VoiceLevelMeter.dbfsFloor, levels[0], accuracy: 0.0001)
  }

  func testFullScaleSignalReportsNearZeroDbfs() {
    let meter = VoiceLevelMeter()
    let levels = runMeter(meter, buffer: fullScalePcm(533))

    XCTAssertEqual(1, levels.count)
    XCTAssertEqual(0.0, levels[0], accuracy: 0.01)
  }

  func testAnIntermediateAmplitudeReportsItsRmsLevel() {
    let meter = VoiceLevelMeter()
    let levels = runMeter(meter, buffer: constantPcm(533, value: 3277))

    XCTAssertEqual(1, levels.count)
    XCTAssertEqual(-20.0, levels[0], accuracy: 0.05)
  }

  func testOneSecondOfAudioEmitsAboutThirtyLevels() {
    let meter = VoiceLevelMeter()
    let buffer = constantPcm(160, value: 3277)
    var levels: [Double] = []

    for _ in 0..<100 {
      buffer.withUnsafeBufferPointer { pointer in
        meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
      }
    }

    XCTAssertEqual(30, levels.count)
  }

  func testAWindowSplitAcrossBuffersEmitsOnce() {
    let meter = VoiceLevelMeter()
    let first = constantPcm(300, value: 3277)
    let second = constantPcm(300, value: 3277)
    var levels: [Double] = []

    first.withUnsafeBufferPointer { pointer in
      meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
    }
    XCTAssertEqual(0, levels.count)

    second.withUnsafeBufferPointer { pointer in
      meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
    }
    XCTAssertEqual(1, levels.count)
  }

  func testResetDropsThePartialWindow() {
    let meter = VoiceLevelMeter()
    let partial = constantPcm(400, value: 3277)
    let remainder = constantPcm(133, value: 3277)
    var levels: [Double] = []

    partial.withUnsafeBufferPointer { pointer in
      meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
    }
    meter.reset()
    remainder.withUnsafeBufferPointer { pointer in
      meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
    }

    XCTAssertEqual(0, levels.count)
  }

  func testAnOddTrailingByteIsIgnored() {
    let meter = VoiceLevelMeter()
    var buffer = constantPcm(VoiceLevelMeter.defaultSampleRate * 2, value: 0)
    buffer.append(1)
    var levels: [Double] = []

    buffer.withUnsafeBufferPointer { pointer in
      meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
    }

    XCTAssertEqual(60, levels.count)
  }

  private func runMeter(_ meter: VoiceLevelMeter, buffer: [UInt8]) -> [Double] {
    var levels: [Double] = []
    buffer.withUnsafeBufferPointer { pointer in
      meter.measure(pointer.baseAddress!, count: pointer.count) { levels.append($0) }
    }

    return levels
  }

  private func constantPcm(_ sampleCount: Int, value: Int) -> [UInt8] {
    var bytes = [UInt8](repeating: 0, count: sampleCount * VoiceLevelMeter.bytesPerSample)
    for index in 0..<sampleCount {
      bytes[index * 2] = UInt8(truncatingIfNeeded: value)
      bytes[index * 2 + 1] = UInt8(truncatingIfNeeded: value >> 8)
    }

    return bytes
  }

  private func fullScalePcm(_ sampleCount: Int) -> [UInt8] {
    var bytes = [UInt8](repeating: 0, count: sampleCount * VoiceLevelMeter.bytesPerSample)
    for index in 0..<sampleCount {
      let value = index % 2 == 0 ? 32767 : -32768
      bytes[index * 2] = UInt8(truncatingIfNeeded: value)
      bytes[index * 2 + 1] = UInt8(truncatingIfNeeded: value >> 8)
    }

    return bytes
  }
}
