import Foundation

/**
 * Measures the audio duration a sealed audio file actually carries, without
 * decrypting: it walks the framed blocks past the v2 header and sums their
 * plaintext sizes (frame size - nonce - tag). A frame the file cannot hold
 * whole (a crash cut the write short) or an aberrant frame size ends the walk
 * cleanly, so a crashed recording reports the audio that reached the disk
 * (isomorphic with Android RecordedAudioMeasurer).
 */
internal enum RecordedAudioMeasurer {

  /// The audio duration in milliseconds the complete, well-sized frames carry.
  internal static func measureDurationMs(of reader: FileHandle, bytesPerSecond: Int) -> Int {
    return measurePlaintextByteCount(of: reader) * 1000 / bytesPerSecond
  }

  /// The plaintext byte count the complete, well-sized frames carry.
  private static func measurePlaintextByteCount(of reader: FileHandle) -> Int {
    let fileLength = reader.seekToEndOfFile()
    reader.seek(toFileOffset: UInt64(SealedAudioBlock.headerTotalLength))
    var plaintextByteCount = 0
    let frameSizeByteCount = SealedAudioBlock.sizeHeaderLength

    while true {
      let sizeData = reader.readData(ofLength: frameSizeByteCount)
      if sizeData.count != frameSizeByteCount {
        return plaintextByteCount // the file ends inside a frame size header
      }

      let frameSize = Int(SealedAudioBlock.parseSize(sizeData))
      if frameSize < SealedAudioBlock.minimumSize || frameSize > SealedAudioBlock.maxFrameSize {
        return plaintextByteCount // aberrant size: the tail is corrupt, stop cleanly
      }
      if reader.offsetInFile + UInt64(frameSize) > fileLength {
        return plaintextByteCount // an incomplete frame: the crash cut it short
      }

      reader.seek(toFileOffset: reader.offsetInFile + UInt64(frameSize))
      plaintextByteCount += frameSize - SealedAudioBlock.nonceLength - SealedAudioBlock.tagLength
    }
  }
}
