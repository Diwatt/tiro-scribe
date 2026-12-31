import type { Guest } from './Guest';
import type { Session } from './Session';

/** One ingestion heartbeat: the guest and session being sealed into the vault, and the elapsed time. */
export class IngestProgress {
    public constructor(
        public readonly guest: Guest,
        public readonly session: Session,
        public readonly sessionIndex: number,
        public readonly nbSessions: number,
        public readonly elapsedMs: number,
    ) {}
}
