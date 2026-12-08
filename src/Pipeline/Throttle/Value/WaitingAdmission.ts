import { Verdict } from './Verdict';
import type { WaitPlan } from './WaitPlan';

/** WaitingAdmission - the job waits on one plan: its reason, its planned delay and the until promise. */
export class WaitingAdmission {
    public readonly verdict = Verdict.Waiting;

    public constructor(public readonly plan: WaitPlan) {}
}
