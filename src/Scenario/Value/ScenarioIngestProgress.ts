import type { ScenarioGuest } from './ScenarioGuest';
import type { ScenarioSession } from './ScenarioSession';

/** One ingestion heartbeat: the guest and session being sealed into the vault, and the elapsed time. */
export class ScenarioIngestProgress {
    public constructor(
        public readonly guest: ScenarioGuest,
        public readonly session: ScenarioSession,
        public readonly sessionIndex: number,
        public readonly nbSessions: number,
        public readonly elapsedMs: number,
    ) {}
}
