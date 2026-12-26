/** One loop step's effect on the frame cursor and the consecutive emission
 * counter of the TDT loop. */
export class TdtLoopStep {
    public constructor(
        public readonly advanceFrames: number,
        public readonly frameEmissions: number,
    ) {}
}
