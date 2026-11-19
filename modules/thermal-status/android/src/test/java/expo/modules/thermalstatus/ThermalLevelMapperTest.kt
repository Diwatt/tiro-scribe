package expo.modules.thermalstatus

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Unit tests for ThermalLevelMapper.
 * Tests mirror iOS ThermalLevelMapperTests on the levels both platforms
 * share; Android additionally carries Severe (3) and Shutdown (5), which iOS
 * never produces (its mapping has no counterpart).
 */
class ThermalLevelMapperTest {

  @Test
  fun `map nominal stays level code zero`() {
    assertEquals(0, ThermalLevelMapper.map(0))
  }

  @Test
  fun `map light stays level code one`() {
    assertEquals(1, ThermalLevelMapper.map(1))
  }

  @Test
  fun `map moderate stays level code two`() {
    assertEquals(2, ThermalLevelMapper.map(2))
  }

  @Test
  fun `map severe stays level code three`() {
    assertEquals(3, ThermalLevelMapper.map(3))
  }

  @Test
  fun `map critical stays level code four`() {
    assertEquals(4, ThermalLevelMapper.map(4))
  }

  @Test
  fun `map shutdown stays level code five`() {
    assertEquals(5, ThermalLevelMapper.map(5))
  }
}
