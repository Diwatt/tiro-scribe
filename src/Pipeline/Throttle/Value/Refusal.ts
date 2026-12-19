import type { RefusedReason } from './RefusedReason';
import { Verdict } from './Verdict';

/** Refusal - the job is refused and the loop stops; the reason feeds the logs. */
export class Refusal {
    public readonly verdict = Verdict.Refused;

    public constructor(public readonly reason: RefusedReason) {}
}
