import type { RefusedReason } from './JobAdmission';
import { Verdict } from './Verdict';

/** RefusedAdmission - the job is refused and the loop stops; the reason feeds the logs. */
export class RefusedAdmission {
    public readonly verdict = Verdict.Refused;

    public constructor(public readonly reason: RefusedReason) {}
}
