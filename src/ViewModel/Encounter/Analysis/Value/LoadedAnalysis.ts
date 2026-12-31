import type { Encounter, EncounterPatient, QueueItem, Transcription } from '@/Entity';
import type { EncounterProgress, EncounterReadiness } from '@/Pipeline';
import type { LoadedPatientConfirmation } from './LoadedPatientConfirmation';

/** One encounter as the analysis follow-up reads it: its queue, transcription,
 * attached subject and waiting confirmation, plus the audio destruction. */
export class LoadedAnalysis {
    public constructor(
        public readonly encounter: Encounter,
        public readonly queueItems: readonly QueueItem[],
        public readonly progress: EncounterProgress,
        public readonly readiness: EncounterReadiness,
        public readonly transcription: Transcription | null,
        public readonly subject: EncounterPatient | null,
        public readonly patientConfirmation: LoadedPatientConfirmation | null,
        public readonly isAudioDestroyed: boolean,
    ) {}
}
