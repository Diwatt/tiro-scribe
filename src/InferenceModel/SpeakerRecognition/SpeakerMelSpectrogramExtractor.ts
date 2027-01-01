import { Container } from '@/Core/Container';
import { SpectrogramException } from '@/Exception';
import { PcmSampleConverter } from '@/Math';
import { MelFilterBankGeometry, MelSpectrogramExtractor } from '../Spectrogram';
import type { MelSpectrogram } from '../Spectrogram';

/**
 * SpeakerMelSpectrogramExtractor - PCM float32 in, the mel spectrogram the
 * CAM++ speaker model consumes out: 80 Kaldi-style filterbank bands,
 * mean-centred per band so every band contributes around zero. TiroDsp takes
 * 16-bit PCM, so float samples convert back before the call.
 */
export class SpeakerMelSpectrogramExtractor {
    public constructor(
        private readonly melExtractor: MelSpectrogramExtractor,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly options: MelFilterBankGeometry = new MelFilterBankGeometry(),
    ) {}

    public async extract(pcm: Float32Array): Promise<Float32Array> {
        if (pcm.length === 0) {
            throw new SpectrogramException('PCM samples are empty');
        }

        const spectrogram = await this.melExtractor.extractMelFilterBank(
            this.sampleConverter.float32ToInt16(pcm),
            this.options,
        );

        return SpeakerMelSpectrogramExtractor.subtractPerBandMean(spectrogram);
    }

    /** Centres each band on its own average over time, leaving only the temporal
     * variation the speaker model uses. */
    private static subtractPerBandMean(spectrogram: MelSpectrogram): Float32Array {
        const { nbFrames, nbBands, values } = spectrogram;
        const bandSums = new Float64Array(nbBands);
        for (let frame = 0; frame < nbFrames; frame += 1) {
            const rowOffset = frame * nbBands;
            for (let band = 0; band < nbBands; band += 1) {
                bandSums[band] += values[rowOffset + band];
            }
        }

        const centred = new Float32Array(values.length);
        for (let frame = 0; frame < nbFrames; frame += 1) {
            const rowOffset = frame * nbBands;
            for (let band = 0; band < nbBands; band += 1) {
                centred[rowOffset + band] = values[rowOffset + band] - bandSums[band] / nbFrames;
            }
        }

        return centred;
    }
}

Container.register(
    SpeakerMelSpectrogramExtractor,
    () => new SpeakerMelSpectrogramExtractor(Container.get(MelSpectrogramExtractor), Container.get(PcmSampleConverter)),
);
