import type { TherapistAccessStatus } from '@/Repository/TherapistRepository';

/** The session entry checked on every startup run: whether a therapist is
 * enrolled, and the pipeline start that follows an active session. Resolved
 * lazily, after the database is ready. */
export class SessionEntry {
    public constructor(
        public readonly getAccessStatus: () => Promise<TherapistAccessStatus>,
        public readonly startPipeline: () => void,
    ) {}
}
