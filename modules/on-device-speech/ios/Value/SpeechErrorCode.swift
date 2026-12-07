import Foundation

/** Stable error codes shared with the JS side, identical on both platforms. */
internal enum SpeechErrorCode: String {
  case assetNotInstalled = "ASSET_NOT_INSTALLED"
  case engineFailed = "ENGINE_FAILED"
  case feedFailed = "FEED_FAILED"
  case resultsFailed = "RESULTS_FAILED"
  case sessionBusy = "SESSION_BUSY"
  case unsupportedDevice = "UNSUPPORTED_DEVICE"
  case unsupportedFile = "UNSUPPORTED_FILE"
}
