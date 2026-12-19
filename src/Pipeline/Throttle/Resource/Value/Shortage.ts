import type { WaitReason } from '../../Postponement/Value/WaitReason';
import { Verdict } from '../../Value/Verdict';

/** Shortage - the demand cannot be reserved now: the reason names what is short. */
export class Shortage {
    public readonly verdict = Verdict.Waiting;

    public constructor(public readonly reason: WaitReason) {}
}
