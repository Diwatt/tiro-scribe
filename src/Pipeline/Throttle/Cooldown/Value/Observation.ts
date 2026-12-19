import type { DeviceState } from '../../../DeviceState/Value/DeviceState';
import type { FinishedStepJob } from '../../../Orchestration/Value/FinishedStepJob';

/**
 * Observation - one finished job as the cooldown learning reads it: the job
 * itself (with its segment timing), the post-job reading and whether a
 * cooling wait happened since the previous job.
 */
export class Observation {
    public constructor(
        public readonly finishedStepJob: FinishedStepJob,
        public readonly deviceStateAfter: DeviceState,
        public readonly hasWaitedForCooling: boolean,
    ) {}
}
