import type { AsrEngineIdentity } from './AsrEngineIdentity';
import { AsrEngineProfile } from './AsrEngineProfile';

/**
 * AsrEngineSpec - what an AsrEngine can do without loading a model: identity,
 * the profile whose audio bound, RAM and version keys it carries, timestamps
 * and runtime thread count.
 */
export class AsrEngineSpec {
    public constructor(
        public readonly identity: AsrEngineIdentity,
        public readonly hasTimestamps: boolean,
        public readonly runtimeThreadCount: number | null,
        // Defaults carry the Whisper profile for engines that build a spec
        // before a profile is selected.
        public readonly profile: AsrEngineProfile = AsrEngineProfile.WHISPER,
    ) {}
}
