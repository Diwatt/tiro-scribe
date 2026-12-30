import type { Encounter } from '@/Entity';

/** One encounter of a patient's sheet as loaded: the encounter, the opening
 * words of its transcript and whether its transcript and speakers are whole. */
export class LoadedPatientEncounter {
    public constructor(
        public readonly encounter: Encounter,
        public readonly openingWords: string,
        public readonly isReadable: boolean,
    ) {}
}
