package expo.modules.devicestatus

import android.app.ActivityManager
import android.content.Context
import io.mockk.every
import io.mockk.mockk
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests for ActivityManagerDeviceMemoryPort.isUnderMemoryPressure: the
 * gate closes at twice the OS low-memory-killer threshold (the safety margin
 * equals the threshold itself) and never anywhere else.
 */
class ActivityManagerDeviceMemoryPortTest {

  private fun portReading(availMem: Long, threshold: Long): ActivityManagerDeviceMemoryPort {
    val activityManager = mockk<ActivityManager>()
    every { activityManager.getMemoryInfo(any()) } answers {
      val memoryInfo = firstArg<ActivityManager.MemoryInfo>()
      memoryInfo.availMem = availMem
      memoryInfo.threshold = threshold
    }
    val context = mockk<Context>()
    every { context.getSystemService(Context.ACTIVITY_SERVICE) } returns activityManager

    return ActivityManagerDeviceMemoryPort(context)
  }

  @Test
  fun `availMem exactly at twice the threshold is under pressure`() {
    assertTrue(portReading(availMem = 644L, threshold = 322L).isUnderMemoryPressure())
  }

  @Test
  fun `availMem above twice the threshold is not under pressure`() {
    assertFalse(portReading(availMem = 645L, threshold = 322L).isUnderMemoryPressure())
  }

  @Test
  fun `a deep under-threshold availMem is under pressure`() {
    assertTrue(portReading(availMem = 100L, threshold = 322L).isUnderMemoryPressure())
  }
}
