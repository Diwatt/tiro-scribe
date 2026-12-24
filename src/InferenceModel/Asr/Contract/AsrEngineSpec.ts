import type { AsrEngineIdentity } from './AsrEngineIdentity';
import { AsrEngineProfile } from './AsrEngineProfile';

/**
 * AsrEngineSpec - what an AsrEngine can do without loading a model: identity,
 * audio bound, timestamps, runtime thread count and profile values.
 */
export class AsrEngineSpec {
    public constructor(
        public readonly identity: AsrEngineIdentity,
        public readonly maxAudioMs: number,
        public readonly hasTimestamps: boolean,
        public readonly runtimeThreadCount: number | null,
        // Defaults carry the Whisper profile for engines that build a spec
        // before a profile is selected; profile-backed engines use fromProfile.
        public readonly maxWindowMs: number = AsrEngineProfile.WHISPER.maxWindowMs,
        public readonly tailMarginMs: number = AsrEngineProfile.WHISPER.tailMarginMs,
        public readonly estimatedRamBytes: number = AsrEngineProfile.WHISPER.estimatedRamBytes,
        public readonly modelVersion: string = AsrEngineProfile.WHISPER.modelVersion,
        public readonly segmentPlanVersion: string = AsrEngineProfile.WHISPER.segmentPlanVersion,
    ) {}

    public static fromProfile(
        identity: AsrEngineIdentity,
        profile: AsrEngineProfile,
        hasTimestamps: boolean,
        runtimeThreadCount: number | null,
    ): AsrEngineSpec {
        return new AsrEngineSpec(
            identity,
            profile.maxAudioMs,
            hasTimestamps,
            runtimeThreadCount,
            profile.maxWindowMs,
            profile.tailMarginMs,
            profile.estimatedRamBytes,
            profile.modelVersion,
            profile.segmentPlanVersion,
        );
    }
}
