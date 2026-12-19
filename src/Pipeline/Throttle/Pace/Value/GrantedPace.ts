import { Verdict } from '../../Value/Verdict';
import type { Pace } from './Pace';

/** GrantedPace - the pace policy lets the job run at this pace. */
export class GrantedPace {
    public readonly verdict = Verdict.Granted;

    public constructor(public readonly pace: Pace) {}
}
