package expo.modules.backgroundexecution

import android.content.pm.ServiceInfo
import expo.modules.backgroundexecution.keepalive.ForegroundServiceTypePolicy
import org.junit.Assert.assertEquals
import org.junit.Test

/** The service type the platform accepts at each SDK level of the support
 * matrix: mediaProcessing from 35, specialUse on 34, no type below. */
class ForegroundServiceTypePolicyTest {
    @Test
    fun `media processing type from API 35 on`() {
        assertEquals(
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING,
            ForegroundServiceTypePolicy.serviceTypeFor(35),
        )
    }

    @Test
    fun `special use type on API 34`() {
        assertEquals(
            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
            ForegroundServiceTypePolicy.serviceTypeFor(34),
        )
    }

    @Test
    fun `no type below API 34`() {
        assertEquals(ForegroundServiceTypePolicy.NO_TYPE, ForegroundServiceTypePolicy.serviceTypeFor(33))
        assertEquals(ForegroundServiceTypePolicy.NO_TYPE, ForegroundServiceTypePolicy.serviceTypeFor(31))
    }
}
