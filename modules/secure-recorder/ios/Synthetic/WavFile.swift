#if DEBUG
import Foundation

/**
 * PCM byte view of one open WAV file (debug builds only): opens the file
 * once, validates the recording contract through WavHeaderParser (PCM 16-bit,
 * mono, 16 kHz - the exact capture format of AudioConfig) and serves reads
 * from the data chunk at any position. No re-encoding happens anywhere: the
 * bytes the microphone would have captured are the bytes this file carries
 * (isomorphic with Android WavFile).
 */
internal final class WavFile {
  private let fileHandle: FileHandle
  private let layout: WavLayout

  private init(fileHandle: FileHandle, layout: WavLayout) {
    self.fileHandle = fileHandle
    self.layout = layout
  }

  internal var pcmByteLength: UInt64 {
    return layout.dataLength
  }

  internal func countRemainingBytesFrom(position: UInt64) -> Int {
    let remaining = layout.dataLength - position
    if remaining == 0 {
      return 0
    }

    return Int(min(remaining, UInt64(Int.max)))
  }

  internal func readAt(position: UInt64, buffer: UnsafeMutablePointer<UInt8>, offset: Int, length: Int) throws -> Int {
    fileHandle.seek(toFileOffset: layout.dataOffset + position)
    guard let chunk = try fileHandle.read(upToCount: length), !chunk.isEmpty else {
      return 0
    }
    chunk.copyBytes(to: buffer.advanced(by: offset), count: chunk.count)

    return chunk.count
  }

  /** Best-effort close: a debug replay source is not worth failing over. */
  internal func close() {
    try? fileHandle.close()
  }

  internal static func open(fileURL: URL) throws -> WavFile {
    let layout = try WavHeaderParser.parse(fileURL: fileURL)
    let fileHandle = try FileHandle(forReadingFrom: fileURL)

    return WavFile(fileHandle: fileHandle, layout: layout)
  }
}
#endif
