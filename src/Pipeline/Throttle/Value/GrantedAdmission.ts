import type { ReservedModels } from '../../ModelLoading/Value/ReservedModels';
import type { ComputeTarget } from './ComputeTarget';
import { Verdict } from './Verdict';

/** GrantedAdmission - the job runs on this target with these reserved models. */
export class GrantedAdmission {
    public readonly verdict = Verdict.Granted;

    public constructor(
        public readonly target: ComputeTarget,
        public readonly models: ReservedModels,
    ) {}
}
