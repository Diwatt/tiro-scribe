package expo.modules.tirodsp

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import expo.modules.kotlin.typedarray.Float32Array
import expo.modules.kotlin.typedarray.Float64Array
import uniffi.tiro_dsp.AsrTimedText
import uniffi.tiro_dsp.GrammarState
import uniffi.tiro_dsp.TiroDsp
import uniffi.tiro_dsp.TokenRule

class TokenRuleRecord : Record {
  @Field var eosId: Int = 0
  @Field var noTimestampsId: Int = 0
  @Field var timestampBeginId: Int = 0
  @Field var maxInitialTimestampIndex: Int = 0
  @Field var suppressTokens: List<Int> = emptyList()
  @Field var beginSuppressTokens: List<Int> = emptyList()
}

class GrammarStateRecord : Record {
  @Field var lastIsTimestamp: Boolean = false
  @Field var penultimateIsTimestamp: Boolean = false
  @Field var lastTimestampId: Int = -1
  @Field var isFirstGeneratedStep: Boolean = false
  @Field var hasTimestamps: Boolean = true
}

/**
 * Expo module exposing the shared Rust DSP core through the UniFFI-generated
 * Kotlin bindings. ISOMORPHIC: matches iOS TiroDspModule method for method.
 */
public class TiroDspModule : Module() {
  private val dsp = TiroDsp()

  override fun definition() = ModuleDefinition {
    Name("TiroDsp")

    AsyncFunction("measureVoicePeriodicityDb") { samplesPcmF32Le: ByteArray, sampleRateHz: Int, hasVoicedFrame: Boolean ->
      dsp.measureVoicePeriodicityDb(samplesPcmF32Le, sampleRateHz.toLong(), hasVoicedFrame)
    }

    Function("measureHighFrequencyEnergyRatioDb") { samplesPcmF32Le: ByteArray, sampleRateHz: Int, voicedFlags: ByteArray ->
      dsp.measureHighFrequencyEnergyRatioDb(samplesPcmF32Le, sampleRateHz.toLong(), voicedFlags)
    }

    AsyncFunction("computeMelFilterBank") { pcmS16Le: ByteArray, sampleRateHz: Int, numMelBins: Int, frameShiftMs: Double, frameLengthMs: Double ->
      dsp.computeMelFilterBank(
        pcmS16Le,
        sampleRateHz.toLong(),
        numMelBins.toLong(),
        frameShiftMs,
        frameLengthMs
      ).dataF32Le
    }

    AsyncFunction("computeAsrMelInput") { pcmS16Le: ByteArray ->
      val melInput = dsp.computeAsrMelInput(pcmS16Le)
      mapOf(
        "dataF32Le" to melInput.dataF32Le,
        "numFrames" to melInput.numFrames.toInt(),
        "numMelBins" to melInput.numMelBins.toInt(),
        "realFrames" to melInput.realFrames.toInt()
      )
    }

    AsyncFunction("computeLogMelSpectrogram") { pcmS16Le: ByteArray, sampleRateHz: Int, numMelBins: Int, frameShiftMs: Double, frameLengthMs: Double, preemphCoeff: Double ->
      dsp.computeLogMelSpectrogram(
        pcmS16Le,
        sampleRateHz.toLong(),
        numMelBins.toLong(),
        frameShiftMs,
        frameLengthMs,
        preemphCoeff
      ).dataF32Le
    }

    Function("pickNextWhisperToken") { scores: Float32Array, nbScores: Int, rule: TokenRuleRecord, grammar: GrammarStateRecord ->
      val pick = dsp.pickNextWhisperToken(
        scores.toDirectBuffer(),
        nbScores.toLong(),
        TokenRule(
          rule.eosId.toLong(),
          rule.noTimestampsId.toLong(),
          rule.timestampBeginId.toLong(),
          rule.maxInitialTimestampIndex.toLong(),
          rule.suppressTokens.map { it.toLong() },
          rule.beginSuppressTokens.map { it.toLong() }
        ),
        GrammarState(
          grammar.lastIsTimestamp,
          grammar.penultimateIsTimestamp,
          grammar.lastTimestampId.toLong(),
          grammar.isFirstGeneratedStep,
          grammar.hasTimestamps
        )
      )
      mapOf("tokenId" to pick.tokenId, "logProbability" to pick.logProbability)
    }

    Function("prepareAsrInput") { samples: Float32Array, targetSampleCount: Int ->
      dsp.prepareAsrInput(samples.toDirectBuffer(), targetSampleCount.toLong())
    }

    Function("splitVoiceprintsInTwoVoices") { vectors: Float64Array, dimension: Int ->
      dsp.splitVoiceprintsInTwoVoices(vectors.toDirectBuffer(), dimension.toLong())
    }

    Function("buildAsrTurns") { tokenPieces: List<String>, frameIndexes: List<Int> ->
      val result = dsp.buildAsrTurns(tokenPieces, frameIndexes.map { it.toLong() })

      mapOf(
        "words" to result.words.map { timedTextMap(it) },
        "turns" to result.turns.map { timedTextMap(it) }
      )
    }
  }

  private fun timedTextMap(timedText: AsrTimedText): Map<String, Any> =
    mapOf(
      "text" to timedText.text,
      "startMs" to timedText.startMs.toInt(),
      "endMs" to timedText.endMs.toInt()
    )
}
