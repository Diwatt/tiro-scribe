import type { DecodeEmission } from './DecodeEmission';
import type { DecodeTiming } from './DecodeTiming';
import type { DecodeTruncation } from './DecodeTruncation';

/**
 * AsrSegmentDecodeReport - the decoding counters of one pipeline ASR segment
 * (what it emitted, whether it truncated, how the call's wall time split) plus
 * the context that interprets them: the encounter, the segment, the runtime
 * thread count and the model identity the counters were measured with.
 */
export class AsrSegmentDecodeReport {
    public constructor(
        public readonly encounterUuid: string,
        public readonly segmentIndex: number,
        public readonly emission: DecodeEmission,
        public readonly truncation: DecodeTruncation,
        public readonly timing: DecodeTiming,
        public readonly runtimeThreadCount: number | null,
        public readonly modelName: string,
    ) {}
}
