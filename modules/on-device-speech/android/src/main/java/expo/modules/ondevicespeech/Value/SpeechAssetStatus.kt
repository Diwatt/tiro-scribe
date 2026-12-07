package expo.modules.ondevicespeech.Value

/** The OS asset state of one language pack, as the platform reports it. */
internal enum class SpeechAssetStatus(val value: String) {
  Unsupported("unsupported"),
  Downloading("downloading"),
  Supported("supported"),
  Installed("installed"),
}
