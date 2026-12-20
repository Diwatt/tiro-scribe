package expo.modules.tirodsp

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import uniffi.tiro_dsp.TiroDsp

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
  }
}
