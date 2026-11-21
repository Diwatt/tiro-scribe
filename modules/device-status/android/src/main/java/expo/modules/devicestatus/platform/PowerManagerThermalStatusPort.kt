package expo.modules.devicestatus

import android.content.Context
import android.os.PowerManager

/**
 * PowerManager-backed port, the Android implementation of the isomorphic
 * ThermalStatusPort surface.
 *
 * API 29+ (currentThermalStatus, status listeners); currentRawHeadroom
 * requires API 31+ and returns NaN when the system throttles the estimator -
 * callers normalize NaN to unknown (null).
 *
 * https://developer.android.com/reference/android/os/PowerManager#getCurrentThermalStatus()
 * https://developer.android.com/reference/android/os/PowerManager#getThermalHeadroom(int)
 */
class PowerManagerThermalStatusPort(context: Context) : ThermalStatusPortInterface {
    private val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager

    override fun currentRawStatus(): Int {
        return powerManager.currentThermalStatus
    }

    override fun currentRawHeadroom(): Double {
        if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S) {
            return Double.NaN
        }

        return powerManager.getThermalHeadroom(0).toDouble()
    }

    override fun addRawStatusListener(listener: (Int) -> Unit) {
        powerManager.addThermalStatusListener { status -> listener(status) }
    }
}
