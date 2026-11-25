import type { AsrEngineIdentity } from './AsrEngineIdentity';

/**
 * AsrEngineSpec - what an AsrEngine can do, read without loading any
 * model: its identity, the longest audio a single transcribe accepts,
 * whether it emits per-segment timestamps and the threadpool size its
 * runtime runs with (null when the engine does not expose one).
 */
export class AsrEngineSpec {
    public constructor(
        public readonly identity: AsrEngineIdentity,
        public readonly maxAudioMs: number,
        public readonly hasTimestamps: boolean,
        public readonly runtimeThreadCount: number | null,
    ) {}
}
