import type { ReservedModelCollection } from '../../ModelLoading/Value/ReservedModelCollection';
import type { WaitReason } from '../Postponement/Value/WaitReason';
import type { ComputeTarget } from './ComputeTarget';
import type { RefusedReason } from './RefusedReason';
import { Verdict } from './Verdict';

/** Grant - the job runs on this target with these reserved models. */
export class Grant {
    public readonly reason: WaitReason | RefusedReason | null = null;
    public readonly verdict = Verdict.Granted;

    public constructor(
        public readonly target: ComputeTarget,
        public readonly models: ReservedModelCollection,
    ) {}
}
