/**
 * StepResult - the result of one step run: the new resume cursor value and
 * whether the step has covered everything that exists so far (a growing vad
 * card keeps plan and asr reopening even after a completed pass).
 */
export class StepResult {
    public constructor(
        public readonly newOffset: number,
        public readonly isStepComplete: boolean,
    ) {}

    public static create(newOffset: number, isStepComplete: boolean): StepResult {
        return new StepResult(newOffset, isStepComplete);
    }
}
