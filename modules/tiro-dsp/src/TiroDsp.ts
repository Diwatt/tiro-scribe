import { requireOptionalNativeModule } from 'expo-modules-core';
import { AsrMelInput } from './AsrMelInput';
import { AsrTimedText, type NativeTimedText } from './AsrTimedText';
import { AsrTurnResult } from './AsrTurnResult';
import { ChosenToken } from './ChosenToken';
import type { GrammarState } from './GrammarState';
import { TiroDspUnavailableException } from './TiroDspUnavailableException';
import type { TokenRule } from './TokenRule';

interface NativeChosenToken {
    tokenId: number;
    logProbability: number;
}

interface NativeAsrMelInputResult {
    dataF32Le: Uint8Array;
    numFrames: number;
    numMelBins: number;
    realFrames: number;
}

interface NativeAsrTurnResult {
    words: NativeTimedText[];
    turns: NativeTimedText[];
}

interface TiroDspModule {
    measureVoicePeriodicityDb(
        samplesPcmF32Le: Uint8Array,
        sampleRateHz: number,
        hasVoicedFrame: boolean,
    ): Promise<number | null>;
    measureHighFrequencyEnergyRatioDb(
        samplesPcmF32Le: Uint8Array,
        sampleRateHz: number,
        voicedFlags: Uint8Array,
    ): number | null;
    computeMelFilterBank(
        pcmS16Le: Uint8Array,
        sampleRateHz: number,
        numMelBins: number,
        frameShiftMs: number,
        frameLengthMs: number,
    ): Promise<Uint8Array>;
    computeLogMelSpectrogram(
        pcmS16Le: Uint8Array,
        sampleRateHz: number,
        numMelBins: number,
        frameShiftMs: number,
        frameLengthMs: number,
        preemphCoeff: number,
    ): Promise<Uint8Array>;
    computeAsrMelInput(pcmS16Le: Uint8Array): Promise<NativeAsrMelInputResult>;
    pickNextWhisperToken(
        scores: Float32Array,
        nbScores: number,
        rule: TokenRule,
        grammarState: GrammarState,
    ): NativeChosenToken;
    prepareAsrInput(samples: Float32Array, targetSampleCount: number): Uint8Array;
    buildAsrTurns(tokenPieces: readonly string[], frameIndexes: readonly number[]): NativeAsrTurnResult;
    splitVoiceprintsInTwoVoices(vectors: Float64Array, dimension: number): Uint8Array;
}

/**
 * TiroDsp - the facade of the native TiroDsp Expo module: resolves the module
 * lazily and converts the JS buffers at the boundary.
 */
export class TiroDsp {
    private module: TiroDspModule | null | undefined = undefined;

    /** Fixed Parakeet encoder mel input (variant A): per-band normalized on the
     * real frames, then zero-padded to 2800 frames, with the real frame count. */
    public async computeAsrMelInput(pcm16Bytes: Uint8Array): Promise<AsrMelInput> {
        const melInput = await this.resolveModule().computeAsrMelInput(pcm16Bytes);

        return new AsrMelInput(
            TiroDsp.toFloat32Array(melInput.dataF32Le),
            melInput.numFrames,
            melInput.numMelBins,
            melInput.realFrames,
        );
    }

    /** Places the decoded SentencePiece pieces on the TDT 80 ms grid and splits
     * them into turns on a 500 ms pause or sentence punctuation: synchronous. */
    public buildAsrTurns(tokenPieces: readonly string[], frameIndexes: readonly number[]): AsrTurnResult {
        const result = this.resolveModule().buildAsrTurns([...tokenPieces], [...frameIndexes]);

        return new AsrTurnResult(
            result.words.map((word) => AsrTimedText.fromNative(word)),
            result.turns.map((turn) => AsrTimedText.fromNative(turn)),
        );
    }

    /** Diarization primitive: splits row-major voiceprint vectors into two
     * voices and returns 0 or 1 per vector; synchronous, doubles stay exact. */
    public splitVoiceprintsInTwoVoices(vectors: Float64Array, dimension: number): Uint8Array {
        return this.resolveModule().splitVoiceprintsInTwoVoices(vectors, dimension);
    }

    public async computeLogMelSpectrogram(
        pcm16Bytes: Uint8Array,
        sampleRateHz: number,
        numMelBins: number,
        frameShiftMs: number,
        frameLengthMs: number,
        preemphCoeff: number,
    ): Promise<ArrayBuffer> {
        const data = await this.resolveModule().computeLogMelSpectrogram(
            pcm16Bytes,
            sampleRateHz,
            numMelBins,
            frameShiftMs,
            frameLengthMs,
            preemphCoeff,
        );

        return TiroDsp.toArrayBuffer(data);
    }

    public async computeMelFilterBank(
        pcm16Bytes: Uint8Array,
        sampleRateHz: number,
        numMelBins: number,
        frameShiftMs: number,
        frameLengthMs: number,
    ): Promise<ArrayBuffer> {
        const data = await this.resolveModule().computeMelFilterBank(
            pcm16Bytes,
            sampleRateHz,
            numMelBins,
            frameShiftMs,
            frameLengthMs,
        );

        return TiroDsp.toArrayBuffer(data);
    }

    public measureHighFrequencyEnergyRatioDb(
        samples: Float32Array,
        sampleRateHz: number,
        voicedFrames: readonly boolean[],
    ): number | null {
        return this.resolveModule().measureHighFrequencyEnergyRatioDb(
            TiroDsp.toSamplesBytes(samples),
            sampleRateHz,
            TiroDsp.toVoicedFlagsBytes(voicedFrames),
        );
    }

    public async measureVoicePeriodicityDb(
        samples: Float32Array,
        sampleRateHz: number,
        hasVoicedFrame: boolean,
    ): Promise<number | null> {
        return this.resolveModule().measureVoicePeriodicityDb(
            TiroDsp.toSamplesBytes(samples),
            sampleRateHz,
            hasVoicedFrame,
        );
    }

    /** Picks the next Whisper token from the raw scores: synchronous, one native
     * call per decode step, no Promise and no JS copy of the score bytes. */
    public pickNextWhisperToken(
        scores: Float32Array,
        rule: TokenRule,
        grammarState: GrammarState,
    ): ChosenToken {
        const nativePick = this.resolveModule().pickNextWhisperToken(
            scores,
            scores.length,
            rule,
            grammarState,
        );

        return new ChosenToken(nativePick.tokenId, nativePick.logProbability);
    }

    /** Conditions the samples handed to Whisper (level, soft knee, padding to
     * the frozen segment and range check): synchronous, one native call per
     * segment, the prepared floats come back as a Float32Array view. */
    public prepareAsrInput(samples: Float32Array, targetSampleCount: number): Float32Array {
        const prepared = this.resolveModule().prepareAsrInput(samples, targetSampleCount);

        return TiroDsp.toFloat32Array(prepared);
    }

    private resolveModule(): TiroDspModule {
        if (this.module === undefined) {
            this.module = requireOptionalNativeModule<TiroDspModule>('TiroDsp') ?? null;
        }
        if (this.module === null) {
            throw new TiroDspUnavailableException('TiroDsp native module is unavailable');
        }

        return this.module;
    }

    private static toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
        if (bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength) {
            return bytes.buffer as ArrayBuffer;
        }

        return bytes.slice().buffer;
    }

    private static toFloat32Array(bytes: Uint8Array): Float32Array {
        if (bytes.byteOffset % 4 === 0 && bytes.byteLength % 4 === 0) {
            return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
        }

        return new Float32Array(bytes.slice().buffer);
    }

    private static toSamplesBytes(samples: Float32Array): Uint8Array {
        return new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
    }

    private static toVoicedFlagsBytes(voicedFrames: readonly boolean[]): Uint8Array {
        const flags = new Uint8Array(voicedFrames.length);
        for (let index = 0; index < voicedFrames.length; index += 1) {
            flags[index] = voicedFrames[index] === true ? 1 : 0;
        }

        return flags;
    }
}
