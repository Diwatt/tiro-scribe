import { requireOptionalNativeModule } from 'expo-modules-core';
import { TiroDspUnavailableException } from './TiroDspUnavailableException';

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
}

/**
 * TiroDsp - the facade of the native TiroDsp Expo module: resolves the module
 * lazily and converts the JS buffers at the boundary.
 */
export class TiroDsp {
    private module: TiroDspModule | null | undefined = undefined;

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
