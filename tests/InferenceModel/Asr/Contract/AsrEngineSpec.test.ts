import { AsrEngineIdentity, AsrEngineProfile, AsrEngineSpec } from '@/InferenceModel/Asr';

const IDENTITY = new AsrEngineIdentity('parakeet-ultra-int8', '8da8w');

describe(AsrEngineSpec, () => {
    it('carries the profile it was built with', () => {
        const spec = new AsrEngineSpec(IDENTITY, true, 6, AsrEngineProfile.PARAKEET_ULTRA);

        expect(spec.identity).toBe(IDENTITY);
        expect(spec.hasTimestamps).toBe(true);
        expect(spec.runtimeThreadCount).toBe(6);
        expect(spec.profile).toBe(AsrEngineProfile.PARAKEET_ULTRA);
        expect(spec.profile.maxAudioMs).toBe(28_000);
        expect(spec.profile.maxWindowMs).toBe(27_500);
        expect(spec.profile.tailMarginMs).toBe(500);
        expect(spec.profile.estimatedRamBytes).toBe(1_300_000_000);
        expect(spec.profile.modelVersion).toBe('parakeet-ultra-int8@8da8w');
        expect(spec.profile.segmentPlanVersion).toBe('segment-plan@v4-parakeet-ultra');
    });

    it('defaults the profile to the Whisper one when omitted', () => {
        const spec = new AsrEngineSpec(IDENTITY, true, null);

        expect(spec.profile).toBe(AsrEngineProfile.WHISPER);
        expect(spec.profile.maxAudioMs).toBe(30_000);
        expect(spec.profile.maxWindowMs).toBe(AsrEngineProfile.WHISPER.maxWindowMs);
        expect(spec.profile.tailMarginMs).toBe(AsrEngineProfile.WHISPER.tailMarginMs);
        expect(spec.profile.estimatedRamBytes).toBe(AsrEngineProfile.WHISPER.estimatedRamBytes);
        expect(spec.profile.modelVersion).toBe(AsrEngineProfile.WHISPER.modelVersion);
        expect(spec.profile.segmentPlanVersion).toBe(AsrEngineProfile.WHISPER.segmentPlanVersion);
    });
});
