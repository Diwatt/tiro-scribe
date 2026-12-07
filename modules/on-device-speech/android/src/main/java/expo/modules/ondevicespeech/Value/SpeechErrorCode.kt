package expo.modules.ondevicespeech.Value

/** Stable error codes shared with the JS side, identical on both platforms. */
internal enum class SpeechErrorCode(val value: String) {
  AssetNotInstalled("ASSET_NOT_INSTALLED"),
  EngineFailed("ENGINE_FAILED"),
  FeedFailed("FEED_FAILED"),
  ResultsFailed("RESULTS_FAILED"),
  SessionBusy("SESSION_BUSY"),
  UnsupportedDevice("UNSUPPORTED_DEVICE"),
  UnsupportedFile("UNSUPPORTED_FILE"),
}
