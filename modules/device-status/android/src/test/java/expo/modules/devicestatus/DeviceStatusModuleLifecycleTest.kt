package expo.modules.devicestatus

import android.content.Context
import android.os.PowerManager
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests for the thermal lifecycle that keeps the DeviceStatusModule
 * from crashing on a system callback delivered after the Expo context is
 * gone (the P1 FATAL IllegalArgumentException on onThermalStatusChanged):
 * the teardown detaches the system listener, and the port really registers
 * and unregisters it on the PowerManager.
 */

/** Records what the module does to its port: the lifecycle seam. */
private class RecordingThermalStatusPort : ThermalStatusPortInterface {
    var nbRegisteredListeners = 0
        private set
    var isDetached = false
        private set

    override fun currentRawStatus(): Int {
        return 0
    }

    override fun currentRawHeadroom(): Double {
        return Double.NaN
    }

    override fun addRawStatusListener(listener: (Int) -> Unit) {
        nbRegisteredListeners += 1
        isDetached = false
    }

    override fun removeRawStatusListeners() {
        nbRegisteredListeners = 0
        isDetached = true
    }
}

class DeviceStatusModuleLifecycleTest {

  @Test
  fun `start registers exactly one system listener`() {
    val port = RecordingThermalStatusPort()
    val module = DeviceStatusModule(
        injectedContext = mockk<Context>(),
        portFactory = { _ -> port },
        memoryPortFactory = { _ -> mockk<DeviceMemoryPortInterface>() },
    )

    module.start()

    assertEquals(1, port.nbRegisteredListeners)
  }

  @Test
  fun `stop detaches the system listener so a late callback cannot reach a destroyed context`() {
    val port = RecordingThermalStatusPort()
    val module = DeviceStatusModule(
        injectedContext = mockk<Context>(),
        portFactory = { _ -> port },
        memoryPortFactory = { _ -> mockk<DeviceMemoryPortInterface>() },
    )
    module.start()

    module.stop()

    assertTrue(port.isDetached)
    assertEquals(0, port.nbRegisteredListeners)
  }

  @Test
  fun `a second start keeps exactly one system listener`() {
    val port = RecordingThermalStatusPort()
    val module = DeviceStatusModule(
        injectedContext = mockk<Context>(),
        portFactory = { _ -> port },
        memoryPortFactory = { _ -> mockk<DeviceMemoryPortInterface>() },
    )
    module.start()
    module.stop()

    module.start()

    assertEquals(1, port.nbRegisteredListeners)
    assertFalse(port.isDetached)
  }
}

class PowerManagerThermalStatusPortTest {

  @Test
  fun `add registers a system listener through the power manager`() {
    val powerManager = mockk<PowerManager>(relaxUnitFun = true)
    val context = mockk<Context>()
    every { context.getSystemService(Context.POWER_SERVICE) } returns powerManager

    val port = PowerManagerThermalStatusPort(context)
    port.addRawStatusListener { _ -> }

    verify(exactly = 1) { powerManager.addThermalStatusListener(any<PowerManager.OnThermalStatusChangedListener>()) }
  }

  @Test
  fun `remove unregisters the very listener add had registered`() {
    val powerManager = mockk<PowerManager>(relaxUnitFun = true)
    val context = mockk<Context>()
    every { context.getSystemService(Context.POWER_SERVICE) } returns powerManager
    val listenerSlot = slot<PowerManager.OnThermalStatusChangedListener>()
    every { powerManager.addThermalStatusListener(capture(listenerSlot)) } returns Unit

    val port = PowerManagerThermalStatusPort(context)
    port.addRawStatusListener { _ -> }
    port.removeRawStatusListeners()

    verify(exactly = 1) { powerManager.removeThermalStatusListener(listenerSlot.captured) }
  }

  @Test
  fun `remove without add never touches the power manager`() {
    val powerManager = mockk<PowerManager>(relaxUnitFun = true)
    val context = mockk<Context>()
    every { context.getSystemService(Context.POWER_SERVICE) } returns powerManager

    val port = PowerManagerThermalStatusPort(context)
    port.removeRawStatusListeners()

    verify(exactly = 0) { powerManager.removeThermalStatusListener(any()) }
  }
}
