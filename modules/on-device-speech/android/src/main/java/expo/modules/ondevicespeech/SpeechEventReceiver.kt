package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechErrorCode
import expo.modules.ondevicespeech.Value.SpeechStatement

/** What the engine reports to the session: hypotheses, finalized statements,
 * failures and the single end. */
internal interface SpeechEventReceiver {
  fun onEnd()

  fun onError(code: SpeechErrorCode, message: String)

  fun onPartial(text: String)

  fun onStatement(statement: SpeechStatement)
}
