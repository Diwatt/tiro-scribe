package expo.modules.devicestatus

import android.app.ActivityManager
import android.content.Context

/**
 * ActivityManager-backed port, the Android implementation of the isomorphic
 * DeviceMemoryPort surface.
 *
 * https://developer.android.com/reference/android/app/ActivityManager.MemoryInfo
 * https://developer.android.com/reference/android/app/ActivityManager#isLowRamDevice()
 */
class ActivityManagerDeviceMemoryPort(context: Context) : DeviceMemoryPortInterface {
    private val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager

    override fun currentAvailableBytes(): Long {
        return readMemoryInfo().availMem
    }

    override fun currentTotalBytes(): Long {
        return readMemoryInfo().totalMem
    }

    override fun isLowRamDevice(): Boolean {
        return activityManager.isLowRamDevice
    }

    override fun isUnderMemoryPressure(): Boolean {
        val memoryInfo = readMemoryInfo()

        // READING: the safety margin equals the OS low-memory-killer threshold
        // itself (~322 MB on a current Pixel), so the gate closes at twice the
        // kill line - never at the RAM estimate of a step demand.
        return memoryInfo.availMem <= memoryInfo.threshold * 2
    }

    private fun readMemoryInfo(): ActivityManager.MemoryInfo {
        val memoryInfo = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(memoryInfo)

        return memoryInfo
    }
}
