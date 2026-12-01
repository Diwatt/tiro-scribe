import XCTest
import Foundation
@testable import SecureRecorder

/**
 * Unit tests for the synthetic microphone (debug builds only). The oracle is
 * the production contract: the bytes a session pulls out of the synthetic
 * source are the WAV's PCM bytes, a resume continues from the shared playhead,
 * a new session replays from the beginning, and a full capture round-trips
 * through EncryptionStream + StreamDecryptionManager byte-identically
 * (isomorphic with Android SyntheticMicrophoneTest).
 */
class SyntheticMicrophoneTests: XCTestCase {

  private var kek: Data!
  private var wavFileURL: URL!
  private var datFileURL: URL!
  private let pcmBytes = Data((0..<4096).map { index -> UInt8 in UInt8(index % 251) })

  override func setUpWithError() throws {
    try super.setUpWithError()

    kek = Data((0..<32).map { _ in UInt8.random(in: 0...255) })
    wavFileURL = FileManager.default.temporaryDirectory.appendingPathComponent("test_synthetic_\(UUID().uuidString).wav")
    datFileURL = FileManager.default.temporaryDirectory.appendingPathComponent("test_synthetic_\(UUID().uuidString).dat")
    try writeWav(to: wavFileURL, pcm: pcmBytes)
  }

  override func tearDown() {
    try? FileManager.default.removeItem(at: wavFileURL)
    try? FileManager.default.removeItem(at: datFileURL)

    super.tearDown()
  }

  // MARK: - Production contract

  func testReadReturnsTheWavPcmBytesInOrder() throws {
    let factory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 1000.0)
    let source = factory.create(sessionId: "session-1")
    source.startRecording()

    var collected = Data()
    while collected.count < pcmBytes.count {
      let chunk = readBytes(source, byteCount: 1024)
      XCTAssertGreaterThan(chunk.count, 0)
      collected.append(chunk)
    }

    XCTAssertEqual(pcmBytes, collected)
  }

  func testAResumeContinuesFromTheSharedPlayheadAndANewSessionReplays() throws {
    let factory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 1000.0)

    let first = factory.create(sessionId: "session-1")
    first.startRecording()
    let head = readBytes(first, byteCount: 10)
    XCTAssertEqual(10, head.count)
    XCTAssertEqual(Data(pcmBytes.prefix(10)), head)

    let resumed = factory.create(sessionId: "session-1")
    resumed.startRecording()
    let tail = readBytes(resumed, byteCount: 20)
    XCTAssertEqual(20, tail.count)
    XCTAssertEqual(pcmBytes.subdata(in: 10..<30), tail)

    let replayed = factory.create(sessionId: "session-2")
    replayed.startRecording()
    let replay = readBytes(replayed, byteCount: 20)
    XCTAssertEqual(20, replay.count)
    XCTAssertEqual(Data(pcmBytes.prefix(20)), replay)
  }

  func testAnExhaustedSourceReturnsZeroWithoutSpinningPastTheStop() throws {
    let factory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 1000.0)
    let source = factory.create(sessionId: "session-1")
    source.startRecording()
    XCTAssertEqual(pcmBytes.count, readOnce(source, byteCount: pcmBytes.count))

    XCTAssertEqual(0, readOnce(source, byteCount: 1024))
    XCTAssertEqual(0, readOnce(source, byteCount: 1024))
  }

  func testAnExhaustedReplayReleasesTheExhaustionWaiter() async throws {
    let factory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 1000.0)
    let source = factory.create(sessionId: "session-1")
    source.startRecording()
    XCTAssertEqual(pcmBytes.count / 2, readOnce(source, byteCount: pcmBytes.count / 2))

    let waiter = Task { await factory.waitForExhaustion() }
    // give the parked waiter a chance to suspend before the replay runs out
    try await Task.sleep(nanoseconds: 50_000_000)
    XCTAssertEqual(pcmBytes.count / 2, readOnce(source, byteCount: pcmBytes.count / 2))
    // the read past the end marks the exhaustion the waiter holds on
    XCTAssertEqual(0, readOnce(source, byteCount: 1024))

    await waiter.value

    // a wait on an already exhausted replay returns at once
    await factory.waitForExhaustion()
  }

  func testACaptureRoundTripsThroughEncryptionAndDecryptionByteIdentically() throws {
    let factory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 1000.0)
    let source = factory.create(sessionId: "session-1")
    source.startRecording()

    let encryptionStream = EncryptionStream(kek: kek, outputFile: datFileURL)
    try encryptionStream.initialize()
    while true {
      let chunk = readBytes(source, byteCount: 700)
      if chunk.isEmpty {
        break
      }
      try encryptionStream.write(data: chunk)
    }
    encryptionStream.close()

    var decrypted = Data()
    let reader = StreamDecryptionManager(kek: kek, encryptedFile: datFileURL)
    while true {
      guard let decryptedChunk = try reader.readNext() else {
        break
      }
      decrypted.append(decryptedChunk.data)
      if decryptedChunk.isLast {
        break
      }
    }

    XCTAssertEqual(pcmBytes, decrypted)
  }

  func testAnOrchestrationCutShortByADeadlineWritesExactlyWhatItReadAcrossAListChunkAndASilentHead() throws {
    let pcm = SyntheticMicrophoneTests.buildPcmWithSilentHead(silenceBytes: 4096, voicedBytes: 123904)
    try SyntheticMicrophoneTests.writeWavWithInfoChunk(to: wavFileURL, pcm: pcm)
    let factory = try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 100.0)
    let source = factory.create(sessionId: "session-1")
    source.startRecording()

    let deadline = Date().addingTimeInterval(0.030)
    let encryptionStream = EncryptionStream(kek: kek, outputFile: datFileURL)
    try encryptionStream.initialize()
    var collected = Data()
    while Date() < deadline {
      let chunk = readBytes(source, byteCount: 1024)
      if !chunk.isEmpty {
        collected.append(chunk)
        try encryptionStream.write(data: chunk)
      }
    }
    source.stopRecording()
    encryptionStream.close()

    var decrypted = Data()
    let reader = StreamDecryptionManager(kek: kek, encryptedFile: datFileURL)
    while true {
      guard let decryptedChunk = try reader.readNext() else {
        break
      }
      decrypted.append(decryptedChunk.data)
      if decryptedChunk.isLast {
        break
      }
    }

    XCTAssertGreaterThan(
      collected.count,
      4096,
      "the truncated capture must cross the silent head into the voice, got \(collected.count) bytes"
    )
    XCTAssertLessThan(
      collected.count,
      pcm.count,
      "the deadline must cut before the file ends, got \(collected.count) bytes"
    )
    XCTAssertEqual(pcm.prefix(collected.count), collected, "the decrypted dat must be the exact data-chunk prefix it read")
    XCTAssertEqual(collected, decrypted, "the dat must hold exactly the bytes the session read")
  }

  func testFromWavRefusesAWavThatIsNotPcm16BitMono16Khz() throws {
    let wrongRateURL = FileManager.default.temporaryDirectory.appendingPathComponent("test_synthetic_rate_\(UUID().uuidString).wav")
    try writeWav(to: wrongRateURL, pcm: pcmBytes, sampleRate: 8000)
    defer {
      try? FileManager.default.removeItem(at: wrongRateURL)
    }

    XCTAssertThrowsError(try SyntheticMicrophoneFactory.fromWav(wavPath: wrongRateURL.path, playbackSpeed: 1000.0)) { error in
      guard let recorderError = error as? SecureRecorderError, case .initializationFailed = recorderError else {
        return XCTFail("Expected SecureRecorderError.initializationFailed, got \(error)")
      }
    }
  }

  func testFromWavRefusesAMissingFileAndASubMinimumPlaybackSpeed() throws {
    XCTAssertThrowsError(try SyntheticMicrophoneFactory.fromWav(wavPath: "/nonexistent/synthetic.wav", playbackSpeed: 1000.0)) { error in
      guard let recorderError = error as? SecureRecorderError, case .initializationFailed = recorderError else {
        return XCTFail("Expected SecureRecorderError.initializationFailed, got \(error)")
      }
    }
    XCTAssertThrowsError(try SyntheticMicrophoneFactory.fromWav(wavPath: wavFileURL.path, playbackSpeed: 0.01)) { error in
      guard let recorderError = error as? SecureRecorderError, case .initializationFailed = recorderError else {
        return XCTFail("Expected SecureRecorderError.initializationFailed, got \(error)")
      }
    }
  }

  // MARK: - Helpers

  /** One blocking read; returns the count the source reported. */
  private func readOnce(_ source: SyntheticMicrophone, byteCount: Int) -> Int {
    var buffer = [UInt8](repeating: 0, count: byteCount)
    let bufferSize = buffer.count

    return buffer.withUnsafeMutableBytes { pointer in
      source.read(pointer.bindMemory(to: UInt8.self).baseAddress!, offset: 0, size: bufferSize)
    }
  }

  /** One blocking read; returns the bytes the source filled. */
  private func readBytes(_ source: SyntheticMicrophone, byteCount: Int) -> Data {
    var buffer = [UInt8](repeating: 0, count: byteCount)
    let bufferSize = buffer.count
    let read = buffer.withUnsafeMutableBytes { pointer in
      source.read(pointer.bindMemory(to: UInt8.self).baseAddress!, offset: 0, size: bufferSize)
    }

    return Data(buffer.prefix(max(read, 0)))
  }

  /** Writes one canonical PCM WAV: 44-byte header, mono 16-bit at the given rate. */
  private func writeWav(to target: URL, pcm: Data, sampleRate: Int = 16_000) throws {
    var header = [UInt8](repeating: 0, count: 44)
    let byteRate = sampleRate * 2
    putAscii(&header, offset: 0, text: "RIFF")
    putLittleEndianUInt32(&header, offset: 4, value: UInt64(36 + pcm.count))
    putAscii(&header, offset: 8, text: "WAVE")
    putAscii(&header, offset: 12, text: "fmt ")
    putLittleEndianUInt32(&header, offset: 16, value: 16)
    putLittleEndianUInt16(&header, offset: 20, value: 1)
    putLittleEndianUInt16(&header, offset: 22, value: 1)
    putLittleEndianUInt32(&header, offset: 24, value: UInt64(sampleRate))
    putLittleEndianUInt32(&header, offset: 28, value: UInt64(byteRate))
    putLittleEndianUInt16(&header, offset: 32, value: 2)
    putLittleEndianUInt16(&header, offset: 34, value: 16)
    putAscii(&header, offset: 36, text: "data")
    putLittleEndianUInt32(&header, offset: 40, value: UInt64(pcm.count))

    var fileData = Data(header)
    fileData.append(pcm)
    try fileData.write(to: target)
  }

  /** Silent digital head first (what a real recording opens with), then non-zero voice-like bytes. */
  private static func buildPcmWithSilentHead(silenceBytes: Int, voicedBytes: Int) -> Data {
    var pcm = Data(count: silenceBytes + voicedBytes)
    for index in 0..<voicedBytes {
      pcm[silenceBytes + index] = UInt8((index % 253) + 1)
    }

    return pcm
  }

  /** The ffmpeg-shaped WAV under test: a LIST/INFO chunk sits between fmt and
   * data, byte-for-byte like lavf63 writes it - the ISFT payload is
   * NUL-terminated and padded to even INSIDE the declared LIST size, so data
   * follows with no extra word pad. */
  private static func writeWavWithInfoChunk(to target: URL, pcm: Data) throws {
    var infoPayload = [UInt8]()
    putStaticAscii(&infoPayload, text: "INFO")
    putStaticAscii(&infoPayload, text: "ISFT")
    putStaticLittleEndianUInt32(&infoPayload, value: 13)
    putStaticAscii(&infoPayload, text: "Lavf63.1.102")
    infoPayload.append(0)
    infoPayload.append(0)

    var bytes = [UInt8]()
    putStaticAscii(&bytes, text: "RIFF")
    putStaticLittleEndianUInt32(&bytes, value: UInt64(44 + infoPayload.count + pcm.count))
    putStaticAscii(&bytes, text: "WAVE")
    putStaticAscii(&bytes, text: "fmt ")
    putStaticLittleEndianUInt32(&bytes, value: 16)
    putStaticLittleEndianUInt16(&bytes, value: 1)
    putStaticLittleEndianUInt16(&bytes, value: 1)
    putStaticLittleEndianUInt32(&bytes, value: 16000)
    putStaticLittleEndianUInt32(&bytes, value: 32000)
    putStaticLittleEndianUInt16(&bytes, value: 2)
    putStaticLittleEndianUInt16(&bytes, value: 16)
    putStaticAscii(&bytes, text: "LIST")
    putStaticLittleEndianUInt32(&bytes, value: UInt64(infoPayload.count))
    bytes.append(contentsOf: infoPayload)
    putStaticAscii(&bytes, text: "data")
    putStaticLittleEndianUInt32(&bytes, value: UInt64(pcm.count))
    bytes.append(contentsOf: pcm)

    try Data(bytes).write(to: target)
  }

  private static func putStaticAscii(_ target: inout [UInt8], text: String) {
    target.append(contentsOf: text.utf8)
  }

  private static func putStaticLittleEndianUInt16(_ target: inout [UInt8], value: Int) {
    target.append(UInt8(value & 0xFF))
    target.append(UInt8((value >> 8) & 0xFF))
  }

  private static func putStaticLittleEndianUInt32(_ target: inout [UInt8], value: UInt64) {
    target.append(UInt8(value & 0xFF))
    target.append(UInt8((value >> 8) & 0xFF))
    target.append(UInt8((value >> 16) & 0xFF))
    target.append(UInt8((value >> 24) & 0xFF))
  }

  private func putAscii(_ target: inout [UInt8], offset: Int, text: String) {
    for (index, byte) in text.utf8.enumerated() {
      target[offset + index] = byte
    }
  }

  private func putLittleEndianUInt16(_ target: inout [UInt8], offset: Int, value: Int) {
    target[offset] = UInt8(value & 0xFF)
    target[offset + 1] = UInt8((value >> 8) & 0xFF)
  }

  private func putLittleEndianUInt32(_ target: inout [UInt8], offset: Int, value: UInt64) {
    target[offset] = UInt8(value & 0xFF)
    target[offset + 1] = UInt8((value >> 8) & 0xFF)
    target[offset + 2] = UInt8((value >> 16) & 0xFF)
    target[offset + 3] = UInt8((value >> 24) & 0xFF)
  }
}
