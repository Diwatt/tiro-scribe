import ExpoModulesCore
import Foundation

/**
 * Expo module exposing the shared Rust DSP core through the UniFFI-generated
 * Swift bindings. ISOMORPHIC: matches Android TiroDspModule method for method.
 */
public class TiroDspModule: Module {
  private let dsp = TiroDsp()

  public func definition() -> ModuleDefinition {
    Name("TiroDsp")

    AsyncFunction("measureVoicePeriodicityDb") {
      (samplesPcmF32Le: Data, sampleRateHz: Int, hasVoicedFrame: Bool) -> Double? in
      return try self.dsp.measureVoicePeriodicityDb(
        samplesPcmF32Le: samplesPcmF32Le,
        sampleRateHz: Int64(sampleRateHz),
        hasVoicedFrame: hasVoicedFrame
      )
    }

    Function("measureHighFrequencyEnergyRatioDb") {
      (samplesPcmF32Le: Data, sampleRateHz: Int, voicedFlags: Data) -> Double? in
      return try self.dsp.measureHighFrequencyEnergyRatioDb(
        samplesPcmF32Le: samplesPcmF32Le,
        sampleRateHz: Int64(sampleRateHz),
        voicedFlags: voicedFlags
      )
    }

    AsyncFunction("computeMelFilterBank") {
      (pcmS16Le: Data, sampleRateHz: Int, numMelBins: Int, frameShiftMs: Double, frameLengthMs: Double) -> Data in
      return try self.dsp.computeMelFilterBank(
        pcmS16Le: pcmS16Le,
        sampleRateHz: Int64(sampleRateHz),
        numMelBins: Int64(numMelBins),
        frameShiftMs: frameShiftMs,
        frameLengthMs: frameLengthMs
      ).dataF32Le
    }

    AsyncFunction("computeLogMelSpectrogram") {
      (pcmS16Le: Data, sampleRateHz: Int, numMelBins: Int, frameShiftMs: Double, frameLengthMs: Double, preemphCoeff: Double) -> Data in
      return try self.dsp.computeLogMelSpectrogram(
        pcmS16Le: pcmS16Le,
        sampleRateHz: Int64(sampleRateHz),
        numMelBins: Int64(numMelBins),
        frameShiftMs: frameShiftMs,
        frameLengthMs: frameLengthMs,
        preemphCoeff: preemphCoeff
      ).dataF32Le
    }
  }
}
