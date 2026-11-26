package expo.modules.backgroundexecution.exception

/** Carries a refused, timed-out or service-failed execution request to
 * JavaScript: the caller logs it and the app stays usable. The reason rides
 * the exception — refused by the system, the service could not enter the
 * foreground, or silent past the request timeout. */
class ExecutionRequestException(message: String, val reason: String, cause: Throwable? = null) : RuntimeException(message, cause) {
    companion object {
        const val REFUSED = "refused"
        const val TIMEOUT = "timeout"
        const val SERVICE_FAILED = "serviceFailed"
    }
}
