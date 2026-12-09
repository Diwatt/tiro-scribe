package expo.modules.ondevicespeech

import expo.modules.ondevicespeech.Value.SpeechErrorCode
import expo.modules.ondevicespeech.Value.SpeechStatement

/** Publishes the session callbacks on the Expo event stream: the module hands
 * over its emitter, the session only sees the handler contract. */
internal class SpeechEventPublisher(private val emit: (String, Map<String, Any>) -> Unit) : SpeechEventReceiver {
  override fun onEnd() {
    emit(END_EVENT, emptyMap())
  }

  override fun onError(code: SpeechErrorCode, message: String) {
    emit(ERROR_EVENT, mapOf("code" to code.value, "message" to message))
  }

  override fun onPartial(text: String) {
    emit(PARTIAL_EVENT, mapOf("text" to text))
  }

  override fun onStatement(statement: SpeechStatement) {
    emit(STATEMENT_EVENT, statement.toMap())
  }

  companion object {
    internal const val END_EVENT = "onEnd"
    internal const val ERROR_EVENT = "onError"
    internal const val PARTIAL_EVENT = "onPartial"
    internal const val STATEMENT_EVENT = "onStatement"
  }
}
