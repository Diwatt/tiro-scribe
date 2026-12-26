import { AsrEngineIdentity, AsrEngineProfile, AsrEngineSpec } from '@/InferenceModel/Asr';

const IDENTITY = new AsrEngineIdentity('parakeet-ultra-int8', '8da8w');

describe(AsrEngineSpec, () => {
    it('copies every profile value through fromProfile', () => {
        const spec = AsrEngineSpec.fromProfile(IDENTITY, AsrEngineProfile.PARAKEET_ULTRA, true, 6);

        expect(spec.identity).toBe(IDENTITY);
        expect(spec.maxAudioMs).toBe(28_000);
        expect(spec.hasTimestamps).toBe(true);
        expect(spec.runtimeThreadCount).toBe(6);
        expect(spec.maxWindowMs).toBe(27_500);
        expect(spec.tailMarginMs).toBe(500);
        expect(spec.estimatedRamBytes).toBe(1_300_000_000);
        expect(spec.modelVersion).toBe('parakeet-ultra-int8@8da8w');
        expect(spec.segmentPlanVersion).toBe('segment-plan@v4-parakeet-ultra');
    });

    it('defaults the profile fields to the Whisper profile when omitted', () => {
        const spec = new AsrEngineSpec(IDENTITY, 30_000, true, null);

        expect(spec.maxWindowMs).toBe(AsrEngineProfile.WHISPER.maxWindowMs);
        expect(spec.tailMarginMs).toBe(AsrEngineProfile.WHISPER.tailMarginMs);
        expect(spec.estimatedRamBytes).toBe(AsrEngineProfile.WHISPER.estimatedRamBytes);
        expect(spec.modelVersion).toBe(AsrEngineProfile.WHISPER.modelVersion);
        expect(spec.segmentPlanVersion).toBe(AsrEngineProfile.WHISPER.segmentPlanVersion);
    });
});
