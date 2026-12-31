import { TiroDsp } from 'tiro-dsp';
import { Container } from '@/Core/Container';
import { SpectrogramException } from '@/Exception';
import type { LogMelSpectrogramGeometry } from './LogMelSpectrogramGeometry';
import type { MelFilterBankGeometry } from './MelFilterBankGeometry';
import { MelSpectrogram } from './MelSpectrogram';

/**
 * MelSpectrogramExtractor – extracts mel spectrograms from 16-bit mono PCM
 * through TiroDsp. PCM leaves as little-endian bytes; spectrograms come back
 * row-major inside a MelSpectrogram.
 */
export class MelSpectrogramExtractor {
    public constructor(private readonly dsp: TiroDsp) {}

    public async extractLogMelSpectrogram(
        pcm16Samples: Int16Array,
        options: LogMelSpectrogramGeometry,
    ): Promise<MelSpectrogram> {
        const pcm16Bytes = MelSpectrogramExtractor.toLittleEndianBytes(pcm16Samples);
        const payload = await this.dsp.computeLogMelSpectrogram(
            pcm16Bytes,
            options.sampleRateHz,
            options.nbBands,
            options.frameShiftMs,
            options.frameLengthMs,
            options.preemphCoeff,
        );

        return MelSpectrogram.fromNative(payload, options.nbBands);
    }

    public async extractMelFilterBank(
        pcm16Samples: Int16Array,
        options: MelFilterBankGeometry,
    ): Promise<MelSpectrogram> {
        const pcm16Bytes = MelSpectrogramExtractor.toLittleEndianBytes(pcm16Samples);
        const payload = await this.dsp.computeMelFilterBank(
            pcm16Bytes,
            options.sampleRateHz,
            options.nbBands,
            options.frameShiftMs,
            options.frameLengthMs,
        );

        return MelSpectrogram.fromNative(payload, options.nbBands);
    }

    private static toLittleEndianBytes(pcm16Samples: Int16Array): Uint8Array {
        if (pcm16Samples.length === 0) {
            throw new SpectrogramException('PCM samples are empty');
        }

        return new Uint8Array(pcm16Samples.buffer, pcm16Samples.byteOffset, pcm16Samples.byteLength);
    }
}

Container.register(MelSpectrogramExtractor, () => new MelSpectrogramExtractor(new TiroDsp()));
