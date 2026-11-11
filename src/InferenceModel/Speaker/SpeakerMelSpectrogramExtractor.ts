import { Container } from '@/Core/Container';
import { SpectrogramException } from '@/Exception';
import { PcmSampleConverter } from '@/Math';
import { MelFilterBankOptions } from '../Spectrogram';
import type { MelSpectrogram } from '../Spectrogram';
import type { MelSpectrogramExtractorInterface } from '../Spectrogram';
import { MelSpectrogramExtractor } from '../Spectrogram';

/**
 * SpeakerMelSpectrogramExtractor - PCM float32 in, the mel spectrogram the
 * CAM++ speaker model consumes out: 80 Kaldi-style filterbank bands,
 * mean-centred per band so every band contributes around zero. The per-band
 * centring is part of the calibrated front-end (09/11 desktop harness): it
 * halves the speaker-verification EER on the Gloria fixtures. The native
 * extractor (kaldi-native-fbank) consumes 16-bit PCM, so float samples
 * convert back before the native call.
 */
export class SpeakerMelSpectrogramExtractor {
    public constructor(
        private readonly melExtractor: MelSpectrogramExtractorInterface,
        private readonly sampleConverter: PcmSampleConverter,
        private readonly options: MelFilterBankOptions = MelFilterBankOptions.create(),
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

    /**
     * Centres each band (a frequency-filter column of the spectrogram) on its
     * own average over time: the constant colour of the recording goes away,
     * only the temporal variation the speaker model uses remains.
     */
    private static subtractPerBandMean(spectrogram: MelSpectrogram): Float32Array {
        const { frameCount, bandCount, values } = spectrogram;
        const bandSums = new Float64Array(bandCount);
        for (let frame = 0; frame < frameCount; frame += 1) {
            const rowOffset = frame * bandCount;
            for (let band = 0; band < bandCount; band += 1) {
                bandSums[band] += values[rowOffset + band];
            }
        }

        const centred = new Float32Array(values.length);
        for (let frame = 0; frame < frameCount; frame += 1) {
            const rowOffset = frame * bandCount;
            for (let band = 0; band < bandCount; band += 1) {
                centred[rowOffset + band] = values[rowOffset + band] - bandSums[band] / frameCount;
            }
        }

        return centred;
    }
}

Container.register(
    SpeakerMelSpectrogramExtractor,
    () => new SpeakerMelSpectrogramExtractor(Container.get(MelSpectrogramExtractor), Container.get(PcmSampleConverter)),
);
