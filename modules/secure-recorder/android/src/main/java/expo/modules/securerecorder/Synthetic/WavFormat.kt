package expo.modules.securerecorder.synthetic

/**
 * The capture contract a synthetic source must carry.
 */
internal data class WavFormat(
  val audioFormat: Int,
  val channels: Int,
  val sampleRate: Long,
  val bitsPerSample: Int,
) {
  fun matchesCaptureFormat(): Boolean {
    return audioFormat == WAVE_FORMAT_PCM &&
      channels == CAPTURE_CHANNELS &&
      sampleRate == CAPTURE_SAMPLE_RATE &&
      bitsPerSample == CAPTURE_BITS_PER_SAMPLE
  }

  fun describe(): String {
    return "format=$audioFormat channels=$channels rate=$sampleRate bits=$bitsPerSample"
  }

  private companion object {
    private const val WAVE_FORMAT_PCM = 1
    private const val CAPTURE_SAMPLE_RATE = 16000L
    private const val CAPTURE_CHANNELS = 1
    private const val CAPTURE_BITS_PER_SAMPLE = 16
  }
}
