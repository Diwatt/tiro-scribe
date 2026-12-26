import type { ModelConfig } from '@/Api';
import { ModelVariantContract } from '@/InferenceModel/Installation/ModelVariantContract';

const makeConfig = (capability: string, id: string): ModelConfig => ({
    capability,
    id,
    version: '1.0.0',
    minAppVersion: '0.0.0',
    requirements: {},
    files: [{ url: 'https://models.example.com/encoder.pte', hash: 'hash', sizeBytes: 16 }],
});

describe('ModelVariantContract', () => {
    describe('isCompatible', () => {
        it('accepts the contracted speaker_id variant', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('speaker_id', 'voxceleb-campp-250f-pte'))).toBe(true);
        });

        it('rejects the legacy 500-frame speaker_id variant', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('speaker_id', 'voxceleb-campp-pte'))).toBe(false);
        });

        it('accepts the contracted vad variant', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('vad', 'silero-vad-v6.3'))).toBe(true);
        });

        it('rejects the legacy silero v5 vad variant', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('vad', 'silero-vad-v5'))).toBe(false);
        });

        it('accepts the contracted pitch and llm variants', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('pitch', 'crepe-tiny'))).toBe(true);
            expect(ModelVariantContract.isCompatible(makeConfig('llm', 'gemma-4-e2b'))).toBe(true);
        });

        it('accepts both supported ASR engine variants', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('asr', 'asr-whisper-large-v3-turbo-int8'))).toBe(true);
            expect(ModelVariantContract.isCompatible(makeConfig('asr', 'asr-parakeet-ultra-int8'))).toBe(true);
        });

        it('rejects an ASR variant no engine profile supports', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('asr', 'asr-legacy'))).toBe(false);
        });

        it('accepts a capability without a contract', () => {
            expect(ModelVariantContract.isCompatible(makeConfig('telemetry', 'anything'))).toBe(true);
        });
    });

    describe('getExpectedVariantIdOf', () => {
        it('answers the contracted variant of a single-variant capability', () => {
            expect(ModelVariantContract.getExpectedVariantIdOf('vad')).toBe('silero-vad-v6.3');
        });

        it('answers null for the multi-variant ASR capability', () => {
            expect(ModelVariantContract.getExpectedVariantIdOf('asr')).toBeNull();
        });

        it('answers null for a capability without a contract', () => {
            expect(ModelVariantContract.getExpectedVariantIdOf('telemetry')).toBeNull();
        });
    });
});
