package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechErrorCode
import expo.modules.ondevicespeech.Value.SpeechStatement

/** Records every event the emitter sends, for the unit tests. */
internal class RecordingSpeechEventReceiver : SpeechEventReceiver {
  internal val codes = mutableListOf<SpeechErrorCode>()
  internal val hypotheses = mutableListOf<String>()
  internal val messages = mutableListOf<String>()
  internal var nbEnds = 0
  internal val statements = mutableListOf<SpeechStatement>()

  override fun onEnd() {
    nbEnds += 1
  }

  override fun onError(code: SpeechErrorCode, message: String) {
    codes.add(code)
    messages.add(message)
  }

  override fun onPartial(text: String) {
    hypotheses.add(text)
  }

  override fun onStatement(statement: SpeechStatement) {
    statements.add(statement)
  }
}
