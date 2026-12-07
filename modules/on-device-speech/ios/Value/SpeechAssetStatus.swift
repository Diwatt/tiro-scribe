import Foundation

/** The OS asset state of one language pack, as the platform reports it. */
internal enum SpeechAssetStatus: String {
  case unsupported = "unsupported"
  case downloading = "downloading"
  case supported = "supported"
  case installed = "installed"
}
