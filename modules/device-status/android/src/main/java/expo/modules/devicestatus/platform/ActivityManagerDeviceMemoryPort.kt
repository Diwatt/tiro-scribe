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

    private fun readMemoryInfo(): ActivityManager.MemoryInfo {
        val memoryInfo = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(memoryInfo)

        return memoryInfo
    }
}
