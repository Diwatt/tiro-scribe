import type { StepKey } from '@/Entity/Value/StepKey';
import type { ScenarioGuest } from './ScenarioGuest';
import type { ScenarioSession } from './ScenarioSession';

/** One ingestion heartbeat: the guest and session in flight, and the pipeline step currently running. */
export class ScenarioIngestProgress {
    public constructor(
        public readonly guest: ScenarioGuest,
        public readonly session: ScenarioSession,
        public readonly sessionIndex: number,
        public readonly nbSessions: number,
        public readonly stepKey: StepKey | null,
        public readonly elapsedMs: number,
    ) {}
}
