import type { SpeechTurn } from '@/Entity';
import type { Track } from './Track';

/**
 * CollationRequest - what one collation pass reads: the reference turns of the
 * encounter, the identity of the source that produced them, and every native
 * track the capture persisted. Both the turns and the track statements may
 * arrive unordered; the collation sorts them itself.
 */
export class CollationRequest {
    public constructor(
        public readonly referenceTurns: readonly SpeechTurn[],
        public readonly referenceSourceId: string,
        public readonly tracks: readonly Track[],
        public readonly locale: string,
    ) {}
}
