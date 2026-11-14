import type { AsrEngineIdentity } from './AsrEngineIdentity';

/**
 * AsrEngineCapabilities - what an AsrEngine can do, read without loading any
 * model: its identity, the longest audio a single transcribe accepts and
 * whether it emits per-segment timestamps.
 */
export class AsrEngineCapabilities {
    public constructor(
        public readonly identity: AsrEngineIdentity,
        public readonly maxAudioMs: number,
        public readonly timestamps: boolean,
    ) {}
}
