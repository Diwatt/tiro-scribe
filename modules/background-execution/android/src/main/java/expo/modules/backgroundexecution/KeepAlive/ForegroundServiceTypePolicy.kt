package expo.modules.backgroundexecution.keepalive

import android.content.pm.ServiceInfo

/**
 * ForegroundServiceTypePolicy - the service type the platform accepts at a
 * given SDK level: mediaProcessing exists from API 35, specialUse from 34,
 * below that startForeground takes no type at all. One policy, one place -
 * the manifest declares both types so each level finds its own.
 */
class ForegroundServiceTypePolicy private constructor() {
    companion object {
        const val NO_TYPE = 0
        const val SPECIAL_USE_API = 34
        const val MEDIA_PROCESSING_API = 35

        fun serviceTypeFor(sdkInt: Int): Int =
            when {
                sdkInt >= MEDIA_PROCESSING_API -> ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING
                sdkInt >= SPECIAL_USE_API -> ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                else -> NO_TYPE
            }
    }
}
