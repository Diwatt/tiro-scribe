import type { AsrEngineIdentity } from './AsrEngineIdentity';

/**
 * AsrEngineSpec - what an AsrEngine can do, read without loading any
 * model: its identity, the longest audio a single transcribe accepts and
 * whether it emits per-segment timestamps.
 */
export class AsrEngineSpec {
    public constructor(
        public readonly identity: AsrEngineIdentity,
        public readonly maxAudioMs: number,
        public readonly hasTimestamps: boolean,
    ) {}
}
