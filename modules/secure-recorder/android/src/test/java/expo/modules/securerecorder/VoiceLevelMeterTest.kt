package expo.modules.securerecorder

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Unit tests for VoiceLevelMeter (Android): RMS to dBFS, digital silence,
 * full scale and the ~30 Hz emission cadence, splitting buffers unchanged.
 * Isomorphic with iOS VoiceLevelMeterTests.
 */
class VoiceLevelMeterTest {

  @Test
  fun `digital silence reports the floor`() {
    val meter = VoiceLevelMeter()
    val levels = runMeter(meter, ByteArray(1066))

    assertEquals(1, levels.size)
    assertEquals(VoiceLevelMeter.DBFS_FLOOR, levels[0], 0.0001)
  }

  @Test
  fun `full scale signal reports near zero dbfs`() {
    val meter = VoiceLevelMeter()
    val levels = runMeter(meter, fullScalePcm(533))

    assertEquals(1, levels.size)
    assertEquals(0.0, levels[0], 0.01)
  }

  @Test
  fun `an intermediate amplitude reports its rms level`() {
    val meter = VoiceLevelMeter()
    val levels = runMeter(meter, constantPcm(533, 3277))

    assertEquals(1, levels.size)
    assertEquals(-20.0, levels[0], 0.05)
  }

  @Test
  fun `one second of audio emits about thirty levels`() {
    val meter = VoiceLevelMeter()
    val buffer = constantPcm(160, 3277)
    val levels = mutableListOf<Double>()

    repeat(100) { meter.measure(buffer, buffer.size) { levels.add(it) } }

    assertEquals(30, levels.size)
  }

  @Test
  fun `a window split across buffers emits once`() {
    val meter = VoiceLevelMeter()
    val first = constantPcm(300, 3277)
    val second = constantPcm(300, 3277)
    val levels = mutableListOf<Double>()

    meter.measure(first, first.size) { levels.add(it) }
    assertEquals(0, levels.size)

    meter.measure(second, second.size) { levels.add(it) }
    assertEquals(1, levels.size)
  }

  @Test
  fun `reset drops the partial window`() {
    val meter = VoiceLevelMeter()
    val partial = constantPcm(400, 3277)
    val remainder = constantPcm(133, 3277)
    val levels = mutableListOf<Double>()

    meter.measure(partial, partial.size) { levels.add(it) }
    meter.reset()
    meter.measure(remainder, remainder.size) { levels.add(it) }

    assertEquals(0, levels.size)
  }

  @Test
  fun `an odd trailing byte is ignored`() {
    val meter = VoiceLevelMeter()
    val buffer = constantPcm(VoiceLevelMeter.DEFAULT_SAMPLE_RATE * 2, 0) + byteArrayOf(1)
    val levels = mutableListOf<Double>()

    meter.measure(buffer, buffer.size) { levels.add(it) }

    assertEquals(60, levels.size)
  }

  private fun runMeter(meter: VoiceLevelMeter, buffer: ByteArray): List<Double> {
    val levels = mutableListOf<Double>()
    meter.measure(buffer, buffer.size) { levels.add(it) }

    return levels
  }

  private fun constantPcm(sampleCount: Int, value: Int): ByteArray {
    val bytes = ByteArray(sampleCount * VoiceLevelMeter.BYTES_PER_SAMPLE)
    for (index in 0 until sampleCount) {
      bytes[index * 2] = (value and 0xFF).toByte()
      bytes[index * 2 + 1] = ((value shr 8) and 0xFF).toByte()
    }

    return bytes
  }

  private fun fullScalePcm(sampleCount: Int): ByteArray {
    val bytes = ByteArray(sampleCount * VoiceLevelMeter.BYTES_PER_SAMPLE)
    for (index in 0 until sampleCount) {
      val value = if (index % 2 == 0) 32767 else -32768
      bytes[index * 2] = (value and 0xFF).toByte()
      bytes[index * 2 + 1] = ((value shr 8) and 0xFF).toByte()
    }

    return bytes
  }
}
