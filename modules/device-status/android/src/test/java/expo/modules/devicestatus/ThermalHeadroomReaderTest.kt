package expo.modules.devicestatus

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Unit tests for ThermalHeadroomReader.
 * Tests match iOS ThermalHeadroomReaderTests on the shared contract (a
 * normalized headroom or null when unknown); the rate-limiting itself is
 * Android-only (PowerManager.getThermalHeadroom throttling). The iOS reader
 * never returns null: its platform side estimates from the level.
 */
class ThermalHeadroomReaderTest {

  @Test
  fun `read returns the headroom when the port answers a number`() {
    val clock = FakeMonotonicClock()
    val port = FakeThermalStatusPort(rawHeadroom = 0.42)
    val reader = ThermalHeadroomReader(port, clock::nowMs)

    assertEquals(0.42, reader.read()!!, 0.0)
  }

  @Test
  fun `read returns null when the port answers NaN`() {
    val port = FakeThermalStatusPort(rawHeadroom = Double.NaN)
    val reader = ThermalHeadroomReader(port) { 0L }

    assertNull(reader.read())
  }

  @Test
  fun `read returns null when the port answers NaN whatever the thermal status`() {
    // the iOS counterpart: the reader never turns a thermal status into a headroom
    for (status in listOf(0, 1, 2, 3)) {
      val port = FakeThermalStatusPort(rawHeadroom = Double.NaN)
      port.rawStatus = status

      assertNull("thermal status $status must not be estimated", ThermalHeadroomReader(port) { 0L }.read())
    }
  }

  @Test
  fun `read within the call interval reuses the cache without calling the port`() {
    val clock = FakeMonotonicClock()
    val port = FakeThermalStatusPort(rawHeadroom = 0.42)
    val reader = ThermalHeadroomReader(port, clock::nowMs)

    reader.read()

    port.rawHeadroom = Double.NaN
    clock.advanceBy(ThermalHeadroomReader.HEADROOM_MIN_CALL_INTERVAL_MS - 1)

    assertEquals(0.42, reader.read()!!, 0.0)
    assertEquals(1, port.nbHeadroomCalls)
  }

  @Test
  fun `read after the call interval calls the port again`() {
    val clock = FakeMonotonicClock()
    val port = FakeThermalStatusPort(rawHeadroom = 0.42)
    val reader = ThermalHeadroomReader(port, clock::nowMs)

    reader.read()
    clock.advanceBy(ThermalHeadroomReader.HEADROOM_MIN_CALL_INTERVAL_MS)
    reader.read()

    assertEquals(2, port.nbHeadroomCalls)
  }

  @Test
  fun `cached NaN stays null until a fresh port call answers`() {
    val clock = FakeMonotonicClock()
    val port = FakeThermalStatusPort(rawHeadroom = Double.NaN)
    val reader = ThermalHeadroomReader(port, clock::nowMs)

    assertNull(reader.read())

    port.rawHeadroom = 0.9
    clock.advanceBy(ThermalHeadroomReader.HEADROOM_MIN_CALL_INTERVAL_MS)

    assertEquals(0.9, reader.read()!!, 0.0)
  }

  private class FakeMonotonicClock {
    private var now = 0L

    fun nowMs(): Long {
      return now
    }

    fun advanceBy(durationMs: Long) {
      now += durationMs
    }
  }

  private class FakeThermalStatusPort(var rawHeadroom: Double) : ThermalStatusPortInterface {
    var nbHeadroomCalls = 0
    var rawStatus: Int = DeviceStatusModule.NOMINAL

    override fun currentRawStatus(): Int {
      return rawStatus
    }

    override fun currentRawHeadroom(): Double {
      nbHeadroomCalls += 1
      return rawHeadroom
    }

    override fun addRawStatusListener(listener: (Int) -> Unit) = Unit

    override fun removeRawStatusListeners() = Unit
  }
}
