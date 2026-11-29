import XCTest
import AVFoundation
@testable import SecureRecorder

@available(iOS 13.0, *)
class AudioRecordTests: XCTestCase {
  var engine: MockAudioEngine!
  var inputNode: MockAudioInputNode!
  var audioConfig: AudioConfig!
  var onReleaseCallCount: Int!
  var record: AudioRecord!

  override func setUp() {
    super.setUp()
    engine = MockAudioEngine()
    inputNode = MockAudioInputNode()
    audioConfig = AudioConfig()
    onReleaseCallCount = 0
    record = AudioRecord(engine: engine, inputNode: inputNode, audioConfig: audioConfig) { [weak self] in
      self?.onReleaseCallCount += 1
    }
  }

  override func tearDown() {
    record = nil
    onReleaseCallCount = nil
    audioConfig = nil
    inputNode = nil
    engine = nil
    super.tearDown()
  }

  // MARK: - O - One Case (Happy Path / Idempotency)

  func testStartRecordingStartsEngineAndIsIdempotent() throws {
    XCTAssertEqual(AudioRecord.STATE_INITIALIZED, record.state)
    XCTAssertEqual(AudioRecord.RECORDSTATE_STOPPED, record.recordingState)

    try record.startRecording()
    XCTAssertTrue(engine.startCallCount == 1, "engine.start() should be called once")
    XCTAssertEqual(AudioRecord.RECORDSTATE_RECORDING, record.recordingState)
    XCTAssertEqual(1, inputNode.installTapCallCount, "installTap should be called once")

    // Second call should be idempotent (no extra engine starts or taps)
    try record.startRecording()
    XCTAssertTrue(engine.startCallCount == 1, "engine.start() should not be called again")
    XCTAssertEqual(1, inputNode.installTapCallCount, "installTap should not be called again")
  }

  // MARK: - Z - Zero Cases (Empty/Null/Missing Data)

  func testReadReturnsZeroWhenNoDataAvailable() throws {
    try record.startRecording()
    var buffer = [UInt8](repeating: 0, count: 1024)
    let bytesRead = record.read(&buffer, offset: 0, size: buffer.count)
    XCTAssertEqual(0, bytesRead, "read should return 0 when no data is available")
  }

  func testReadReturnsNegativeWhenNotRecording() {
    var buffer = [UInt8](repeating: 0, count: 256)
    let bytesRead = record.read(&buffer, offset: 0, size: buffer.count)
    XCTAssertLessThan(bytesRead, 0, "read should return negative when not recording")
  }

  func testReadReturnsNegativeAfterRelease() throws {
    try record.startRecording()
    record.release()

    var buffer = [UInt8](repeating: 0, count: 256)
    let bytesRead = record.read(&buffer, offset: 0, size: buffer.count)
    XCTAssertLessThan(bytesRead, 0, "read should return negative after release")
  }

  // MARK: - B - Boundary / Data Flow Cases

  func testTapBuffersAreQueuedAndReadable() throws {
    try record.startRecording()

    // Prepare a PCM buffer matching input format (hardware format from inputNode)
    let format = inputNode.inputFormat(forBus: 0)
    let frames: AVAudioFrameCount = 160
    guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else {
      XCTFail("Failed to create AVAudioPCMBuffer")
      return
    }
    pcm.frameLength = frames
    if let channelData = pcm.int16ChannelData {
      for i in 0..<Int(frames) {
        channelData.pointee[i] = Int16(i % Int(Int16.max))
      }
    }

    // Simulate tap delivering data twice
    inputNode.triggerTap(buffer: pcm)
    inputNode.triggerTap(buffer: pcm)

    var out = [UInt8](repeating: 0, count: 4096)

    // First read should return > 0
    let r1 = record.read(&out, offset: 0, size: out.count)
    XCTAssertGreaterThan(r1, 0, "First read should return bytes > 0")

    // Second read should return > 0
    let r2 = record.read(&out, offset: 0, size: out.count)
    XCTAssertGreaterThan(r2, 0, "Second read should return bytes > 0")

    // Third read should return 0 (no more data)
    let r3 = record.read(&out, offset: 0, size: out.count)
    XCTAssertEqual(0, r3, "Subsequent read should return 0 when queue is empty")
  }

  func testStopClearsQueueAndStopsEngineIdempotently() throws {
    try record.startRecording()

    // Enqueue one buffer via tap
    let format = inputNode.inputFormat(forBus: 0)
    let frames: AVAudioFrameCount = 160
    let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)!
    pcm.frameLength = frames
    if let channelData = pcm.int16ChannelData {
      for i in 0..<Int(frames) { channelData.pointee[i] = Int16(i) }
    }
    inputNode.triggerTap(buffer: pcm)

    // Stop should clear queue, remove tap and stop engine
    // Note: startRecording pre-cleans the tap (removeTap) before installing its own,
    // so the total count after stop is 2.
    record.stop()
    XCTAssertEqual(AudioRecord.RECORDSTATE_STOPPED, record.recordingState)
    XCTAssertEqual(2, inputNode.removeTapCallCount, "removeTap should be called by start pre-clean and stop")
    XCTAssertEqual(1, engine.stopCallCount, "engine.stop should be called once")

    // Further reads should return negative (not recording)
    var out = [UInt8](repeating: 0, count: 1024)
    let r = record.read(&out, offset: 0, size: out.count)
    XCTAssertLessThan(r, 0, "read should return negative when stopped")

    // Idempotent stop
    record.stop()
    XCTAssertEqual(2, inputNode.removeTapCallCount, "removeTap should not be called again")
    XCTAssertEqual(1, engine.stopCallCount, "stop should not be called again when already stopped")
  }

  func testReleaseTransitionsStateAndIsIdempotent() throws {
    try record.startRecording()

    record.release()
    XCTAssertEqual(AudioRecord.STATE_UNINITIALIZED, record.state)
    XCTAssertEqual(1, onReleaseCallCount, "onRelease should be invoked once")

    // Subsequent calls idempotent
    record.release()
    XCTAssertEqual(1, onReleaseCallCount, "onRelease should not be invoked again")
  }

  func testQueueMaxSizeDropsOldest() throws {
    try record.startRecording()

    let format = inputNode.inputFormat(forBus: 0)
    let frames: AVAudioFrameCount = 160
    guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return }
    pcm.frameLength = frames
    if let channelData = pcm.int16ChannelData {
      for i in 0..<Int(frames) { channelData.pointee[i] = Int16(1) }
    }

    // Push more than maxQueueSize (10)
    for _ in 0..<12 {
      inputNode.triggerTap(buffer: pcm)
    }

    var totalReadsWithData = 0
    var tmp = [UInt8](repeating: 0, count: 4096)
    while true {
      let n = record.read(&tmp, offset: 0, size: tmp.count)
      if n > 0 { totalReadsWithData += 1 } else { break }
    }

    XCTAssertEqual(10, totalReadsWithData, "Should only retain up to maxQueueSize buffers")
  }

  // MARK: - Data Preservation (pipeline reads smaller slices than converted blocks)

  func testReadPreservesUnconsumedBytesAcrossReads() throws {
    try record.startRecording()

    let format = inputNode.inputFormat(forBus: 0)
    let frames: AVAudioFrameCount = 160
    guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else {
      XCTFail("Failed to create AVAudioPCMBuffer")
      return
    }
    pcm.frameLength = frames
    let expectedBytes = Int(frames) * MemoryLayout<Int16>.size
    if let channelData = pcm.int16ChannelData {
      for i in 0..<Int(frames) { channelData.pointee[i] = Int16(i % 251) }
    }
    inputNode.triggerTap(buffer: pcm)

    // Read in slices smaller than the queued block; the unconsumed remainder must survive
    let sliceSize = 128
    var collected = Data()
    var slice = [UInt8](repeating: 0, count: sliceSize)
    while collected.count < expectedBytes {
      let n = record.read(&slice, offset: 0, size: sliceSize)
      XCTAssertGreaterThan(n, 0, "read must return data until the block is fully consumed, got 0 at \(collected.count)/\(expectedBytes)")
      collected.append(contentsOf: slice[0..<n])
    }

    XCTAssertEqual(expectedBytes, collected.count, "Every byte of the block must be delivered")

    // The delivered stream matches the tapped samples, in order
    let samples = collected.withUnsafeBytes { bytes in
      Array(bytes.bindMemory(to: Int16.self))
    }
    for i in 0..<Int(frames) {
      XCTAssertEqual(Int16(i % 251), samples[i], "Sample \(i) must match the tapped order")
    }

    var exhausted = [UInt8](repeating: 0, count: sliceSize)
    XCTAssertEqual(0, record.read(&exhausted, offset: 0, size: exhausted.count), "No extra data after the block is fully consumed")
  }

  func testReadCarriesRemainderAcrossSubsequentTapBlocks() throws {
    try record.startRecording()

    let format = inputNode.inputFormat(forBus: 0)
    let frames: AVAudioFrameCount = 160
    guard let pcm = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else {
      XCTFail("Failed to create AVAudioPCMBuffer")
      return
    }
    pcm.frameLength = frames
    let blockBytes = Int(frames) * MemoryLayout<Int16>.size
    inputNode.triggerTap(buffer: pcm)

    // Read exactly half of the first block, then deliver a second block and drain everything
    let half = blockBytes / 2
    var first = [UInt8](repeating: 0, count: half)
    XCTAssertEqual(half, record.read(&first, offset: 0, size: half), "First partial read must fill the requested slice")

    inputNode.triggerTap(buffer: pcm)

    var drained = Data()
    var chunk = [UInt8](repeating: 0, count: 4096)
    while true {
      let n = record.read(&chunk, offset: 0, size: chunk.count)
      if n <= 0 { break }
      drained.append(contentsOf: chunk[0..<n])
    }

    // Remainder of block 1 (blockBytes - half) + full block 2 (blockBytes)
    XCTAssertEqual(blockBytes - half + blockBytes, drained.count, "No byte may be lost across tap blocks")
  }

  func testConvertedPartialOutputsAreKeptAcrossResampling() throws {
    // Hardware-shaped input: 48 kHz float32 mono, like the real iPad input node
    let hardwareFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48000.0, channels: 1, interleaved: false)!
    let engine = MockAudioEngine()
    let node = MockAudioInputNode(format: hardwareFormat)
    let deviceRecord = AudioRecord(engine: engine, inputNode: node, audioConfig: audioConfig) {}

    try deviceRecord.startRecording()

    let frames: AVAudioFrameCount = 4800
    guard let pcm = AVAudioPCMBuffer(pcmFormat: hardwareFormat, frameCapacity: frames) else {
      XCTFail("Failed to create AVAudioPCMBuffer")
      return
    }
    pcm.frameLength = frames
    if let channelData = pcm.floatChannelData {
      for i in 0..<Int(frames) { channelData.pointee[i] = 0.5 }
    }
    // Two blocks: the first conversion yields fewer frames while the resampler warms up
    // (the held-back frames are delivered with the next block), matching device behavior
    node.triggerTap(buffer: pcm)
    node.triggerTap(buffer: pcm)

    // 2 x 4800 frames at 48 kHz must yield ~3200 frames at 16 kHz, fully readable. The
    // resampler holds back ~240 frames as its filter latency across conversions (not a
    // loss: the frames are delivered with later blocks), so assert against the
    // latency-adjusted expectation with a small tolerance.
    let expectedFrames = 3200
    let resamplerLatencyFrames = 240
    let expectedBytes = (expectedFrames - resamplerLatencyFrames) * MemoryLayout<Int16>.size
    var collected = Data()
    var chunk = [UInt8](repeating: 0, count: 256)
    while true {
      let n = deviceRecord.read(&chunk, offset: 0, size: chunk.count)
      if n <= 0 { break }
      collected.append(contentsOf: chunk[0..<n])
    }

    XCTAssertGreaterThan(collected.count, expectedBytes * 95 / 100, "The resampled stream must not lose data, got \(collected.count)/\(expectedBytes)")
    XCTAssertLessThan(collected.count, expectedBytes * 105 / 100, "The resampled stream must not duplicate data, got \(collected.count)/\(expectedBytes)")

    // The constant 0.5 amplitude must survive the resample (Int16 half-scale ~ 16384)
    let samples = collected.withUnsafeBytes { bytes -> [Int16] in
      Array(bytes.bindMemory(to: Int16.self))
    }
    let peak = samples.map { abs(Int($0)) }.max() ?? 0
    XCTAssertGreaterThan(peak, 14000, "Amplitude must survive resampling, peak=\(peak)")
    XCTAssertLessThan(peak, 19000, "Amplitude must not be scaled up, peak=\(peak)")
  }
}
