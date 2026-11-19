package expo.modules.thermalstatus

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests for ThermalLevelChangeTracker.
 * Tests match iOS ThermalLevelChangeTrackerTests structure, case names and
 * expectations one to one.
 */
class ThermalLevelChangeTrackerTest {

  @Test
  fun `first read primes the baseline without being new`() {
    val tracker = ThermalLevelChangeTracker()

    assertFalse(tracker.isNewLevel(0))
  }

  @Test
  fun `same level again is not new`() {
    val tracker = ThermalLevelChangeTracker()

    tracker.isNewLevel(1)

    assertFalse(tracker.isNewLevel(1))
  }

  @Test
  fun `a different level is new`() {
    val tracker = ThermalLevelChangeTracker()

    tracker.isNewLevel(1)

    assertTrue(tracker.isNewLevel(2))
  }

  @Test
  fun `going back to an earlier level is new`() {
    val tracker = ThermalLevelChangeTracker()

    tracker.isNewLevel(2)

    assertTrue(tracker.isNewLevel(1))
  }
}
