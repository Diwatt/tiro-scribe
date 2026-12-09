package expo.modules.ondevicespeech.Platform

import android.content.Intent
import android.media.AudioFormat
import android.os.Build
import android.os.ParcelFileDescriptor
import android.speech.RecognizerIntent
import expo.modules.ondevicespeech.Platform.Value.WavPcmFormat
import expo.modules.ondevicespeech.Value.TranscriptionOptions

/** Builds the recognizer intents: the base request (locale, free form, offline)
 * shared by the support check and the pack download, and the transcription
 * that reads the fed PCM pipe (EXTRA_AUDIO_SOURCE) with the requested
 * formatting, segmentation and word attributes. */
internal class SpeechRecognitionIntent {
  internal fun getIntentOf(locale: String, options: TranscriptionOptions, audioSource: ParcelFileDescriptor): Intent =
    getBaseIntentOf(locale).apply {
      putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, audioSource)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, WavPcmFormat.SAMPLE_RATE_HZ)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
      putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, WavPcmFormat.CHANNEL_COUNT)
      if (options.segmentedSession) {
        putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        putExtra(RecognizerIntent.EXTRA_REQUEST_WORD_TIMING, true)
        putExtra(RecognizerIntent.EXTRA_REQUEST_WORD_CONFIDENCE, true)
      }
    }

  internal fun getSupportIntentOf(locale: String): Intent = getBaseIntentOf(locale)

  private fun getBaseIntentOf(locale: String): Intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
  }

  companion object {
    internal const val INJECTION_MIN_API = Build.VERSION_CODES.TIRAMISU
  }
}
