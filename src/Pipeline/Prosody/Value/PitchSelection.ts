import type { ProsodyTurn } from './ProsodyTurn';
import type { RejectedMeasure } from './RejectedMeasure';

/** The subject turns surviving both pitch filters, with every rejected pitch sample. */
export class PitchSelection {
    public constructor(
        public readonly retainedTurns: readonly ProsodyTurn[],
        public readonly rejected: readonly RejectedMeasure[],
    ) {}
}
