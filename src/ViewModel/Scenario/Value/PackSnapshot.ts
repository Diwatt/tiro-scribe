import type { Pack } from '@/Scenario';
import type { ScenarioProgressView } from './ScenarioProgressView';
import type { ScenarioRunPhase } from './ScenarioRunPhase';

/** The pack as the loader screen reads it right now: what was read, the sessions
 * already ingested, the practitioner enrollment, the run phase and its failure. */
export class PackSnapshot {
    public constructor(
        public readonly pack: Pack,
        public readonly ingestedSessionIds: ReadonlySet<string>,
        public readonly isTherapistEnrolled: boolean,
        public readonly isTherapistEnrolling: boolean,
        public readonly phase: ScenarioRunPhase,
        public readonly progress: ScenarioProgressView | null,
        public readonly failureMessage: string | null,
    ) {}
}
