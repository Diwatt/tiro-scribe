package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechErrorCode

/** Failure of the on-device speech module, carrying a shared stable code for
 * the JS side. */
internal class SpeechException(message: String, val code: SpeechErrorCode) : Exception(message)
