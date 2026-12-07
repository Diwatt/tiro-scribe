package expo.modules.ondevicespeech.Platform

import android.os.Bundle
import android.speech.RecognitionPart
import android.speech.SpeechRecognizer
import expo.modules.ondevicespeech.Value.SpeechWord

/** Maps the recognition result bundles of the on-device recognizer to the
 * module statements: the text, and every word part the engine attached,
 * whatever bundle key carries it (the exact key is confirmed empirically on
 * device - see getKeyTypesOf). */
internal class RecognitionResultsParser {
  /** The key set with each value's runtime type: the empirical probe that
   * tells which key carries the RecognitionPart list on the FR pack. */
  internal fun getKeyTypesOf(result: Bundle): Map<String, String> =
    result.keySet().associateWith { key -> result.get(key)?.javaClass?.simpleName ?: "null" }

  internal fun getTextOf(result: Bundle): String {
    val alternatives = result.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)

    return alternatives?.firstOrNull()?.trim() ?: ""
  }

  internal fun getWordsOf(result: Bundle): List<SpeechWord> {
    val parts = mutableListOf<RecognitionPart>()
    for (key in result.keySet()) {
      addPartsOf(result.get(key), parts)
    }

    return parts.map { part ->
      val formatted = part.formattedText
      val raw = part.rawText
      SpeechWord(
        text = if (formatted.isNullOrEmpty()) raw ?: "" else formatted,
        startMs = part.timestampMillis,
        endMs = 0,
        confidence = getConfidenceOf(part.confidenceLevel),
      )
    }
  }

  private fun addPartsOf(value: Any?, parts: MutableList<RecognitionPart>) {
    when (value) {
      is List<*> -> value.forEach { element -> addPartsOf(element, parts) }
      is Array<*> -> value.forEach { element -> addPartsOf(element, parts) }
      is RecognitionPart -> parts.add(value)
      is Bundle -> value.keySet().forEach { key -> addPartsOf(value.get(key), parts) }
    }
  }

  private fun getConfidenceOf(level: Int): Double = when (level) {
    RecognitionPart.CONFIDENCE_LEVEL_HIGH -> 1.0
    RecognitionPart.CONFIDENCE_LEVEL_MEDIUM_HIGH -> 0.8
    RecognitionPart.CONFIDENCE_LEVEL_MEDIUM -> 0.6
    RecognitionPart.CONFIDENCE_LEVEL_MEDIUM_LOW -> 0.4
    RecognitionPart.CONFIDENCE_LEVEL_LOW -> 0.2
    else -> 0.0
  }
}
