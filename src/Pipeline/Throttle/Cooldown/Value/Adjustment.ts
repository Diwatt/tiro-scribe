import type { LearnedCalibration } from './LearnedCalibration';
import type { RatioChange } from './RatioChange';

/** Adjustment - what one governed job answers: the moved calibration and the
 * ratio change when the ratio actually moved, null otherwise. */
export class Adjustment {
    public constructor(
        public readonly learnedCalibration: LearnedCalibration,
        public readonly change: RatioChange | null,
    ) {}
}
