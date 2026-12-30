import type { Encounter, EncounterSubject, QueueItem, Transcription } from '@/Entity';
import type { EncounterProgress, EncounterReadiness } from '@/Pipeline';
import type { LoadedSubjectConfirmation } from './LoadedSubjectConfirmation';

/** One encounter as the analysis follow-up reads it: its queue, transcription,
 * attached subject and waiting confirmation, plus the audio destruction. */
export class LoadedEncounterAnalysis {
    public constructor(
        public readonly encounter: Encounter,
        public readonly queueItems: readonly QueueItem[],
        public readonly progress: EncounterProgress,
        public readonly readiness: EncounterReadiness,
        public readonly transcription: Transcription | null,
        public readonly subject: EncounterSubject | null,
        public readonly subjectConfirmation: LoadedSubjectConfirmation | null,
        public readonly isAudioDestroyed: boolean,
    ) {}
}
