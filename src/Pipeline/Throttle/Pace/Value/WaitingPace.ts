import type { ResumeCondition } from '../../Postponement/Value/ResumeCondition';
import type { WaitReason } from '../../Postponement/Value/WaitReason';
import { Verdict } from '../../Value/Verdict';

/** WaitingPace - the pace policy holds the job until the resume condition lifts; the reason feeds the logs. */
export class WaitingPace {
    public readonly verdict = Verdict.Waiting;

    public constructor(
        public readonly reason: WaitReason,
        public readonly resumeWhen: ResumeCondition,
    ) {}
}
