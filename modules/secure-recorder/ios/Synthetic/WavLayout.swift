#if DEBUG
import Foundation

/**
 * Where the PCM bytes sit inside the WAV file.
 */
internal struct WavLayout {
  let dataOffset: UInt64
  let dataLength: UInt64
}
#endif
