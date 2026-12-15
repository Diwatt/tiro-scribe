import type { RejectedMeasure } from '../../Measure/Value/RejectedMeasure';
import type { ProsodyTurn } from './ProsodyTurn';

/** The subject turns surviving both pitch filters, with every rejected pitch sample. */
export class PitchSelection {
    public constructor(
        public readonly retainedTurns: readonly ProsodyTurn[],
        public readonly rejected: readonly RejectedMeasure[],
    ) {}
}
