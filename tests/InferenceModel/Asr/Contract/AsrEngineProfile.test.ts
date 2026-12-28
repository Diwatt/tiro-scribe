import { AsrEngineKind, AsrEngineProfile } from '@/InferenceModel/Asr';

describe(AsrEngineProfile, () => {
    it('exposes the Whisper profile values', () => {
        const profile = AsrEngineProfile.WHISPER;

        expect(profile.kind).toBe(AsrEngineKind.Whisper);
        expect(profile.catalogueVariantId).toBe('asr-whisper-large-v3-turbo-int8');
        expect(profile.maxAudioMs).toBe(30_000);
        expect(profile.tailMarginMs).toBe(1_000);
        expect(profile.maxWindowMs).toBe(29_000);
        expect(profile.maxRunMs).toBe(30_000);
        expect(profile.energySearchMs).toBe(5_000);
        expect(profile.microPauseMinFrames).toBe(0);
        expect(profile.tailPaddingMs).toBe(200);
        expect(profile.estimatedRamBytes).toBe(1_600_000_000);
        expect(profile.modelVersion).toBe('whisper-large-v3-turbo-int8@8da8w-v2');
        expect(profile.segmentPlanVersion).toBe('segment-plan@v4');
    });

    it('exposes the Parakeet-ultra profile values', () => {
        const profile = AsrEngineProfile.PARAKEET_ULTRA;

        expect(profile.kind).toBe(AsrEngineKind.ParakeetUltra);
        expect(profile.catalogueVariantId).toBe('asr-parakeet-ultra-int8');
        expect(profile.maxAudioMs).toBe(28_000);
        expect(profile.tailMarginMs).toBe(500);
        expect(profile.maxWindowMs).toBe(27_500);
        expect(profile.maxRunMs).toBe(27_500);
        expect(profile.energySearchMs).toBe(17_400);
        expect(profile.microPauseMinFrames).toBe(4);
        expect(profile.tailPaddingMs).toBe(448);
        expect(profile.estimatedRamBytes).toBe(1_300_000_000);
        expect(profile.modelVersion).toBe('parakeet-ultra-int8@8da8w');
        expect(profile.segmentPlanVersion).toBe('segment-plan@v4-parakeet-ultra');
    });

    it('resolves each engine kind to its profile', () => {
        expect(AsrEngineProfile.getProfile(AsrEngineKind.Whisper)).toBe(AsrEngineProfile.WHISPER);
        expect(AsrEngineProfile.getProfile(AsrEngineKind.ParakeetUltra)).toBe(AsrEngineProfile.PARAKEET_ULTRA);
    });

    it('resolves a profile from its catalogue variant id', () => {
        expect(AsrEngineProfile.fromCatalogueVariantId('asr-whisper-large-v3-turbo-int8')).toBe(AsrEngineProfile.WHISPER);
        expect(AsrEngineProfile.fromCatalogueVariantId('asr-parakeet-ultra-int8')).toBe(AsrEngineProfile.PARAKEET_ULTRA);
    });

    it('answers null for an unknown catalogue variant id', () => {
        expect(AsrEngineProfile.fromCatalogueVariantId('something-else')).toBeNull();
    });
});
