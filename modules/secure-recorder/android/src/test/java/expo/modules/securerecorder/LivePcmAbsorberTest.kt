package expo.modules.securerecorder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests for LivePcmAbsorber.
 * Each conditional branch has at least one test: inactive absorber drops,
 * full queue gap marker, gap coalescing, ended pull-through, fresh-capture
 * reset.
 */
class LivePcmAbsorberTest {

  @Test
  fun `Inactive absorber counts consumed samples without queueing`() {
    val absorber = LivePcmAbsorber()

    absorber.absorb(ByteArray(64))

    assertEquals(32L, absorber.getConsumedSamples())
    assertNull(absorber.take())
  }

  @Test
  fun `Active absorber queues every lot in order with its absolute start sample`() {
    val absorber = LivePcmAbsorber()
    absorber.activate()

    absorber.absorb(ByteArray(20))
    absorber.absorb(ByteArray(30))

    val first = absorber.take()
    val second = absorber.take()
    assertNotNull(first)
    assertNotNull(second)
    assertEquals(0L, first?.startSample)
    assertEquals(10, first?.nbSamples)
    assertEquals(10L, second?.startSample)
    assertEquals(15, second?.nbSamples)
    assertNull(absorber.take())
  }

  @Test
  fun `Full queue turns the arriving lot into a gap marker`() {
    val absorber = LivePcmAbsorber(maxPendingBytes = 16)
    absorber.activate()

    absorber.absorb(ByteArray(16))
    absorber.absorb(ByteArray(20))

    val samples = absorber.take()
    val gap = absorber.take()
    assertNotNull(samples)
    assertFalse(samples?.isGap == true)
    assertNotNull(gap)
    assertTrue(gap?.isGap == true)
    assertEquals(8L, gap?.startSample)
    assertEquals(10, gap?.nbSamples)
    assertNull(absorber.take())
  }

  @Test
  fun `Consecutive saturated lots coalesce into one gap marker`() {
    val absorber = LivePcmAbsorber(maxPendingBytes = 16)
    absorber.activate()

    absorber.absorb(ByteArray(16))
    absorber.absorb(ByteArray(20))
    absorber.absorb(ByteArray(24))

    val samples = absorber.take()
    val gap = absorber.take()
    assertNotNull(samples)
    assertNotNull(gap)
    assertEquals(8L, gap?.startSample)
    assertEquals(22, gap?.nbSamples)
    assertNull(absorber.take())
  }

  @Test
  fun `Gap markers count as consumed samples in the counter`() {
    val absorber = LivePcmAbsorber(maxPendingBytes = 16)
    absorber.activate()

    absorber.absorb(ByteArray(16))
    absorber.absorb(ByteArray(20))

    assertEquals(18L, absorber.getConsumedSamples())
  }

  @Test
  fun `Ended absorber pulls its pending lots through then reports ended`() {
    val absorber = LivePcmAbsorber()
    absorber.activate()
    absorber.absorb(ByteArray(10))
    absorber.markEnded()

    absorber.absorb(ByteArray(10))

    assertNotNull(absorber.take())
    assertNull(absorber.take())
    assertTrue(absorber.isEnded())
  }

  @Test
  fun `Deactivate drops the pending lots`() {
    val absorber = LivePcmAbsorber()
    absorber.activate()
    absorber.absorb(ByteArray(10))
    absorber.deactivate()

    assertNull(absorber.take())
    assertFalse(absorber.isEnded())
  }

  @Test
  fun `Reset clears the counter and the ended flag for a fresh capture`() {
    val absorber = LivePcmAbsorber()
    absorber.activate()
    absorber.absorb(ByteArray(16))
    absorber.markEnded()
    absorber.reset()

    assertEquals(0L, absorber.getConsumedSamples())
    assertFalse(absorber.isEnded())
    // The module re-activates the absorber after the fresh session start:
    // reset does not activate on its own.
    absorber.activate()
    absorber.absorb(ByteArray(8))

    assertEquals(0L, absorber.take()?.startSample)
    assertEquals(4L, absorber.getConsumedSamples())
  }
}
