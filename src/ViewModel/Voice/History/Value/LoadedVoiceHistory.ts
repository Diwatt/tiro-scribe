import type { EncounterPatient } from '@/Entity';
import type { VoiceHistory } from '@/Pipeline';

/** The voice history screen's facts: the subject reading and the patient's
 * voice series up to the reference encounter. */
export class LoadedVoiceHistory {
    public constructor(
        public readonly subject: EncounterPatient | null,
        public readonly history: VoiceHistory,
    ) {}
}
