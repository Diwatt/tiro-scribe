import type { ReservedModelCollection } from '../../../ModelLoading/Value/ReservedModelCollection';
import type { ComputeTarget } from '../../Value/ComputeTarget';
import { Verdict } from '../../Value/Verdict';

/** Reservation - the job runs on this target with these frozen model capabilities. */
export class Reservation {
    public readonly verdict = Verdict.Granted;

    public constructor(
        public readonly target: ComputeTarget,
        public readonly models: ReservedModelCollection,
    ) {}
}
