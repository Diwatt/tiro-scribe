import type { Pace } from './Pace';
import { Verdict } from '../../Value/Verdict';

/** GrantedPace - the pace policy lets the job run at this pace. */
export class GrantedPace {
    public readonly verdict = Verdict.Granted;

    public constructor(public readonly pace: Pace) {}
}
