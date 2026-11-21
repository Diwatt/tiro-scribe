#if DEBUG
import Foundation

/**
 * Parses the RIFF chunk list of a WAV file (debug builds only) and validates
 * the capture contract on the way: only fmt and data are interpreted, unknown
 * chunks are skipped whole (RIFF pads odd sizes to the next word)
 * (isomorphic with Android WavHeaderParser).
 */
internal enum WavHeaderParser {
  private static let riffHeaderLength = 12
  private static let riffMagicOffset = 0
  private static let waveMagicOffset = 8
  private static let chunkHeaderLength = 8
  private static let chunkIdLength = 4
  private static let chunkSizeOffset = 4
  private static let formatChunkId = "fmt "
  private static let dataChunkId = "data"
  private static let audioFormatOffset = 0
  private static let channelsOffset = 2
  private static let sampleRateOffset = 4
  private static let bitsPerSampleOffset = 14

  internal static func parse(fileURL: URL) throws -> WavLayout {
    let fileHandle = try FileHandle(forReadingFrom: fileURL)
    defer {
      try? fileHandle.close()
    }

    try requireRiffHeader(fileHandle, fileURL: fileURL)

    return try findDataChunk(fileHandle, fileURL: fileURL)
  }

  /** Validates the leading RIFF/WAVE magic; the reader then sits on the first chunk header. */
  private static func requireRiffHeader(_ fileHandle: FileHandle, fileURL: URL) throws {
    guard let riffHeader = try fileHandle.read(upToCount: WavHeaderParser.riffHeaderLength),
          riffHeader.count == WavHeaderParser.riffHeaderLength,
          hasAscii(riffHeader, offset: WavHeaderParser.riffMagicOffset, text: "RIFF"),
          hasAscii(riffHeader, offset: WavHeaderParser.waveMagicOffset, text: "WAVE") else {
      throw SecureRecorderError.initializationFailed("Synthetic microphone is not a RIFF/WAVE file: \(fileURL.lastPathComponent)")
    }
  }

  /** Walks the chunk list until the data chunk: fmt is validated on the way,
   * unknown chunks are skipped whole. A zero-size data chunk is skipped like
   * any unknown one - a WAV that carries no bytes is no replay source. */
  private static func findDataChunk(_ fileHandle: FileHandle, fileURL: URL) throws -> WavLayout {
    var format: WavFormat?
    while true {
      guard let header = try readChunkHeader(fileHandle) else {
        break
      }
      switch header.id {
      case WavHeaderParser.formatChunkId:
        format = try readFormat(fileHandle, chunkSize: header.size)
      case WavHeaderParser.dataChunkId:
        try requireCaptureFormat(format, fileURL: fileURL)
        if header.size > 0 {
          return WavLayout(dataOffset: fileHandle.offsetInFile, dataLength: header.size)
        }
      default:
        skipChunk(fileHandle, size: header.size)
      }
    }

    throw SecureRecorderError.initializationFailed("Synthetic microphone WAV carries no data chunk: \(fileURL.lastPathComponent)")
  }

  /** Reads one chunk prologue, nil when the file ends before a full one. */
  private static func readChunkHeader(_ fileHandle: FileHandle) throws -> ChunkHeader? {
    guard let header = try fileHandle.read(upToCount: WavHeaderParser.chunkHeaderLength),
          header.count == WavHeaderParser.chunkHeaderLength else {
      return nil
    }

    return ChunkHeader(
      id: String(data: header.subdata(in: 0..<WavHeaderParser.chunkIdLength), encoding: .ascii) ?? "",
      size: readLittleEndianUInt32(header, WavHeaderParser.chunkSizeOffset)
    )
  }

  /** Jumps over one chunk body, word padding included. */
  private static func skipChunk(_ fileHandle: FileHandle, size: UInt64) {
    let paddedSize = size + (size % 2)
    fileHandle.seek(toFileOffset: fileHandle.offsetInFile + paddedSize)
  }

  private static func readFormat(_ fileHandle: FileHandle, chunkSize: UInt64) throws -> WavFormat {
    guard let bytes = try fileHandle.read(upToCount: Int(chunkSize)), bytes.count == Int(chunkSize) else {
      throw SecureRecorderError.initializationFailed("Synthetic microphone WAV has a truncated fmt chunk")
    }

    return WavFormat(
      audioFormat: readLittleEndianUInt16(bytes, WavHeaderParser.audioFormatOffset),
      channels: readLittleEndianUInt16(bytes, WavHeaderParser.channelsOffset),
      sampleRate: readLittleEndianUInt32(bytes, WavHeaderParser.sampleRateOffset),
      bitsPerSample: readLittleEndianUInt16(bytes, WavHeaderParser.bitsPerSampleOffset)
    )
  }

  private static func requireCaptureFormat(_ format: WavFormat?, fileURL: URL) throws {
    guard let wavFormat = format else {
      throw SecureRecorderError.initializationFailed("Synthetic microphone WAV has no fmt chunk: \(fileURL.lastPathComponent)")
    }
    if !wavFormat.matchesCaptureFormat() {
      throw SecureRecorderError.initializationFailed(
        "Synthetic microphone must be PCM 16-bit mono 16 kHz, got \(wavFormat.describe()): \(fileURL.lastPathComponent)"
      )
    }
  }

  private static func hasAscii(_ bytes: Data, offset: Int, text: String) -> Bool {
    let expected = Array(text.utf8)

    return expected.indices.allSatisfy { bytes[offset + $0] == UInt8(expected[$0]) }
  }

  private static func readLittleEndianUInt16(_ bytes: Data, _ offset: Int) -> Int {
    let lowByte = Int(bytes[offset])
    let highByte = Int(bytes[offset + 1])

    return lowByte | (highByte << 8)
  }

  private static func readLittleEndianUInt32(_ bytes: Data, _ offset: Int) -> UInt64 {
    let lowHalf = UInt64(readLittleEndianUInt16(bytes, offset))
    let highHalf = UInt64(readLittleEndianUInt16(bytes, offset + 2))

    return lowHalf | (highHalf << 16)
  }

  /** One 8-byte RIFF chunk prologue. */
  private struct ChunkHeader {
    let id: String
    let size: UInt64
  }
}
#endif
