import ExpoModulesCore
import Foundation

struct TokenRuleRecord: Record {
  @Field var eosId: Int = 0
  @Field var noTimestampsId: Int = 0
  @Field var timestampBeginId: Int = 0
  @Field var maxInitialTimestampIndex: Int = 0
  @Field var suppressTokens: [Int] = []
  @Field var beginSuppressTokens: [Int] = []
}

struct GrammarStateRecord: Record {
  @Field var lastIsTimestamp: Bool = false
  @Field var penultimateIsTimestamp: Bool = false
  @Field var lastTimestampId: Int = -1
  @Field var isFirstGeneratedStep: Bool = false
  @Field var hasTimestamps: Bool = true
}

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

    AsyncFunction("computeAsrMelInput") {
      (pcmS16Le: Data) -> [String: Any] in
      let melInput = try self.dsp.computeAsrMelInput(pcmS16Le: pcmS16Le)

      return [
        "dataF32Le": melInput.dataF32Le,
        "numFrames": Int(melInput.numFrames),
        "numMelBins": Int(melInput.numMelBins),
        "realFrames": Int(melInput.realFrames),
      ]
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

    Function("pickNextWhisperToken") {
      (scores: Float32Array, nbScores: Int, rule: TokenRuleRecord, grammar: GrammarStateRecord) -> [String: Any] in
      let pick = try self.dsp.pickNextWhisperToken(
        scoresF32Le: Data(bytesNoCopy: scores.rawPointer, count: scores.byteLength, deallocator: .none),
        nbScores: Int64(nbScores),
        rule: TokenRule(
          eosId: Int64(rule.eosId),
          noTimestampsId: Int64(rule.noTimestampsId),
          timestampBeginId: Int64(rule.timestampBeginId),
          maxInitialTimestampIndex: Int64(rule.maxInitialTimestampIndex),
          suppressTokens: rule.suppressTokens.map { Int64($0) },
          beginSuppressTokens: rule.beginSuppressTokens.map { Int64($0) }
        ),
        grammarState: GrammarState(
          lastIsTimestamp: grammar.lastIsTimestamp,
          penultimateIsTimestamp: grammar.penultimateIsTimestamp,
          lastTimestampId: Int64(grammar.lastTimestampId),
          isFirstGeneratedStep: grammar.isFirstGeneratedStep,
          hasTimestamps: grammar.hasTimestamps
        )
      )

      return ["tokenId": pick.tokenId, "logProbability": pick.logProbability]
    }

    Function("prepareAsrInput") {
      (samples: Float32Array, targetSampleCount: Int) -> Data in
      return try self.dsp.prepareAsrInput(
        samplesF32Le: Data(bytesNoCopy: samples.rawPointer, count: samples.byteLength, deallocator: .none),
        targetSampleCount: Int64(targetSampleCount)
      )
    }

    Function("splitVoiceprintsInTwoVoices") {
      (vectors: Float64Array, dimension: Int) -> Data in
      return try self.dsp.splitVoiceprintsInTwoVoices(
        vectorsF64Le: Data(bytesNoCopy: vectors.rawPointer, count: vectors.byteLength, deallocator: .none),
        dimension: Int64(dimension)
      )
    }

    Function("buildAsrTurns") {
      (tokenPieces: [String], frameIndexes: [Int]) -> [String: Any] in
      let result = try self.dsp.buildAsrTurns(
        tokenPieces: tokenPieces,
        frameIndexes: frameIndexes.map { Int64($0) }
      )

      return [
        "words": result.words.map { self.timedTextDictionary($0) },
        "turns": result.turns.map { self.timedTextDictionary($0) },
      ]
    }
  }

  private func timedTextDictionary(_ timedText: AsrTimedText) -> [String: Any] {
    return ["text": timedText.text, "startMs": Int(timedText.startMs), "endMs": Int(timedText.endMs)]
  }
}
