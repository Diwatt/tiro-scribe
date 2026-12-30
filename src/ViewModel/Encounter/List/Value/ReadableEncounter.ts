import type { Encounter } from '@/Entity';
import type { EncounterReadiness } from '@/Pipeline';

/** A readable encounter with the readiness its queue items give it, as the home lists it. */
export class ReadableEncounter {
    public constructor(
        public readonly encounter: Encounter,
        public readonly readiness: EncounterReadiness,
    ) {}
}
