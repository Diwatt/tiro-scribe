package expo.modules.securerecorder.synthetic

/**
 * Where the PCM bytes sit inside the WAV file.
 */
internal data class WavLayout(
  val dataOffset: Long,
  val dataLength: Long,
)
