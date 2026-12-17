package expo.modules.backgroundexecution.exception

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test

/**
 * Unit tests for ExecutionRequestException: the reason constants are the
 * vocabulary the module rejects with, the cause chains the underlying error.
 */
class ExecutionRequestExceptionTest {
    @Test
    fun `reasons carry the wire values of the shared contract`() {
        assertEquals("refused", ExecutionRequestException.REFUSED)
        assertEquals("timeout", ExecutionRequestException.TIMEOUT)
        assertEquals("serviceFailed", ExecutionRequestException.SERVICE_FAILED)
    }

    @Test
    fun `carries the message and the reason`() {
        val exception = ExecutionRequestException("the system refused", ExecutionRequestException.REFUSED)

        assertEquals("the system refused", exception.message)
        assertEquals(ExecutionRequestException.REFUSED, exception.reason)
    }

    @Test
    fun `chains the underlying cause`() {
        val cause = IllegalStateException("boom")
        val exception = ExecutionRequestException("start failed", ExecutionRequestException.SERVICE_FAILED, cause)

        assertSame(cause, exception.cause)
    }
}
