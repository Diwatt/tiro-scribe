import type { RefusedReason } from '../../Value/RefusedReason';
import { Verdict } from '../../Value/Verdict';

/** RefusedPace - the pace policy stops the loop; the reason feeds the logs. */
export class RefusedPace {
    public readonly verdict = Verdict.Refused;

    public constructor(public readonly reason: RefusedReason) {}
}
