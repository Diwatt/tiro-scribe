import ExpoModulesCore
import Foundation

/// Carries a refused or timed-out execution request to JavaScript: the caller
/// maps the rejection code (START_FAILED / REQUEST_TIMEOUT) to the typed
/// exception and the app stays usable. ISOMORPHIC: Android rejects with the
/// same codes - Expo Swift has no (code, message, error) rejection, so the
/// code rides the exception itself.
public final class ExecutionRequestException: Exception {
    public static let startFailed = "START_FAILED"
    public static let requestTimeout = "REQUEST_TIMEOUT"

    public init(code: String, message: String) {
        super.init(name: "ExecutionRequestException", description: message, code: code)
    }
}
