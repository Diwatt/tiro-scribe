import type { Encounter } from '@/Entity';
import type { StepKey } from '@/Entity/Value/StepKey';
import type { EncounterProgress } from '@/Pipeline';

/** Dataclass: one encounter whose queue still holds work, with how far its
 * processing went and the step the worker runs on it right now (null when
 * the worker is elsewhere). */
export class QueuedEncounterProgress {
    public constructor(
        public readonly encounter: Encounter,
        public readonly progress: EncounterProgress,
        public readonly runningStep: StepKey | null,
    ) {}

    public isRunning(): boolean {
        return this.runningStep !== null;
    }
}
