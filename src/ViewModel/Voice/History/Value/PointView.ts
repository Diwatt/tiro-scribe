import type { PointTone } from './PointTone';

/** One plotted point of a patient's voice history, in the app wording. */
export class PointView {
    public constructor(
        public readonly encounterId: string,
        public readonly dateLabel: string,
        public readonly value: number | null,
        public readonly valueLabel: string,
        public readonly tone: PointTone,
        public readonly exclusionReasonLabel: string | null,
        public readonly isCurrentEncounter: boolean,
    ) {}
}
