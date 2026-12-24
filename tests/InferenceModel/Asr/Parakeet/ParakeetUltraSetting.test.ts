import { AsrException } from '@/Exception';
import { ParakeetUltraSetting } from '@/InferenceModel/Asr';
import { ParakeetTestAssets } from '../../../helpers/ParakeetTestAssets';

describe(ParakeetUltraSetting, () => {
    it('reads the bundle generation config and derives the frame geometry', () => {
        const setting = ParakeetTestAssets.setting();

        expect(setting.vocabSize).toBe(8193);
        expect(setting.blankTokenId).toBe(8192);
        expect(setting.decoderStartTokenId).toBe(8192);
        expect(setting.padTokenId).toBe(2);
        expect(setting.eosTokenId).toBe(3);
        expect(setting.durations).toEqual([0, 1, 2, 3, 4]);
        expect(setting.maxSymbolsPerStep).toBe(10);
        expect(setting.numDecoderLayers).toBe(2);
        expect(setting.decoderHiddenSize).toBe(640);
        expect(setting.subsamplingFactor).toBe(8);
        expect(setting.frameMs).toBe(80);
        expect(setting.melWindowFrames).toBe(2800);
        expect(setting.numMelBins).toBe(128);
        expect(setting.sampleRateHz).toBe(16_000);
        expect(setting.nbDurationClasses).toBe(5);
        expect(setting.nbEncoderFrames).toBe(350);
        expect(setting.melEnvelopeMs).toBe(28_000);
    });

    it('rejects a payload missing a required field', () => {
        const { vocab_size: _vocabSize, ...incomplete } = ParakeetTestAssets.generationConfig();

        expect(() => ParakeetUltraSetting.fromAssets(incomplete)).toThrow(AsrException);
        expect(() => ParakeetUltraSetting.fromAssets(incomplete)).toThrow(/generation_config\.json is invalid/);
    });

    it('rejects a blank token outside the vocabulary', () => {
        const config = { ...ParakeetTestAssets.generationConfig(), blank_token_id: 8193 };

        expect(() => ParakeetUltraSetting.fromAssets(config)).toThrow(/blank token 8193 sits outside/);
    });

    it('rejects a decoder start token outside the vocabulary', () => {
        const config = { ...ParakeetTestAssets.generationConfig(), decoder_start_token_id: 9000 };

        expect(() => ParakeetUltraSetting.fromAssets(config)).toThrow(/decoder start token 9000 sits outside/);
    });

    it('rejects a mel window that is not a multiple of the subsampling factor', () => {
        const config = { ...ParakeetTestAssets.generationConfig(), mel_window_frames: 2801 };

        expect(() => ParakeetUltraSetting.fromAssets(config)).toThrow(/is not a multiple of the subsampling factor/);
    });
});
