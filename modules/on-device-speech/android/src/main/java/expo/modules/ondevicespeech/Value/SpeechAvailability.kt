package expo.modules.ondevicespeech.Value

/** What the device answers before a run: whether the on-device engine exists
 * and where the language pack stands. */
internal data class SpeechAvailability(
  val isOnDeviceAvailable: Boolean,
  val status: SpeechAssetStatus,
  val installedLanguages: List<String>,
  val pendingLanguages: List<String>,
  val supportedLanguages: List<String>,
) {
  internal fun toMap(): Map<String, Any> = mapOf(
    "isOnDeviceAvailable" to isOnDeviceAvailable,
    "status" to status.value,
    "installedLanguages" to installedLanguages,
    "pendingLanguages" to pendingLanguages,
    "supportedLanguages" to supportedLanguages,
  )
}
