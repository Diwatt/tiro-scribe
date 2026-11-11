/**
 * SpeakerMelSpectrogramExtractor Tests - ZOMBIE Methodology
 *
 * Z - Zero: empty PCM is rejected before any native call
 * O - One: one chunk of PCM produces one band-centred spectrogram
 * M - Many: every frame/band pair is centred on its band mean
 * B - Boundaries: int16 conversion of the float extremes
 * I - Interfaces: the native extractor receives Int16Array + default options
 * E - Exceptions: empty PCM throws SpectrogramException
 */

import { SpectrogramException } from '@/Exception';
import { MelFilterBankOptions } from '@/InferenceModel/Spectrogram';
import { MelSpectrogram } from '@/InferenceModel/Spectrogram';
import type { MelSpectrogramExtractorInterface } from '@/InferenceModel/Spectrogram';
import { SpeakerMelSpectrogramExtractor } from '@/InferenceModel/Speaker/SpeakerMelSpectrogramExtractor';
import { PcmSampleConverter } from '@/Math';

const makeMelExtractor = (spectrogram: MelSpectrogram): MelSpectrogramExtractorInterface =>
    ({
        extractLogMelSpectrogram: jest.fn(),
        extractMelFilterBank: jest.fn().mockResolvedValue(spectrogram),
    }) as unknown as MelSpectrogramExtractorInterface;

describe('SpeakerMelSpectrogramExtractor', () => {
    it('converts float PCM to int16 and hands it to the native extractor', async () => {
        const melExtractor = makeMelExtractor(MelSpectrogram.create(new Float32Array([1, 1]), 1));
        const extractor = new SpeakerMelSpectrogramExtractor(melExtractor, new PcmSampleConverter());

        await extractor.extract(new Float32Array([1.0, -1.0, 0.5]));

        expect(melExtractor.extractMelFilterBank).toHaveBeenCalledTimes(1);
        const [pcm16, options] = jest.mocked(melExtractor.extractMelFilterBank).mock.calls[0];
        expect(Array.from(pcm16)).toEqual([32767, -32768, 16384]);
        expect(options).toBeInstanceOf(MelFilterBankOptions);
        expect(options.bandCount).toBe(80);
    });

    it('centres every band on its mean across frames', async () => {
        const spectrogram = MelSpectrogram.create(new Float32Array([1, 2, 3, 4]), 2);
        const extractor = new SpeakerMelSpectrogramExtractor(makeMelExtractor(spectrogram), new PcmSampleConverter());

        const spectrogramValues = await extractor.extract(new Float32Array([0.1, 0.1]));

        expect(spectrogramValues).toEqual(new Float32Array([-1, -1, 1, 1]));
    });

    it('rejects empty PCM before calling the native extractor', async () => {
        const melExtractor = makeMelExtractor(MelSpectrogram.create(new Float32Array([1]), 1));
        const extractor = new SpeakerMelSpectrogramExtractor(melExtractor, new PcmSampleConverter());

        await expect(extractor.extract(new Float32Array())).rejects.toThrow(SpectrogramException);
        expect(melExtractor.extractMelFilterBank).not.toHaveBeenCalled();
    });

    it('propagates native extractor failures', async () => {
        const melExtractor = makeMelExtractor(MelSpectrogram.create(new Float32Array([1]), 1));
        jest.mocked(melExtractor.extractMelFilterBank).mockRejectedValueOnce(new Error('native failure'));
        const extractor = new SpeakerMelSpectrogramExtractor(melExtractor, new PcmSampleConverter());

        await expect(extractor.extract(new Float32Array([0.1]))).rejects.toThrow('native failure');
    });
});
