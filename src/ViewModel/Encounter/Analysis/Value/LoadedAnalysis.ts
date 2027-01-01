import type { Encounter, QueueItem, Transcription } from '@/Entity';
import type { EncounterProgress, EncounterReadiness } from '@/Pipeline';
import type { AttachedPatient } from './AttachedPatient';

/** One encounter as the analysis follow-up reads it: its queue, transcription,
 * attached subject and waiting confirmation, plus the audio destruction. */
export class LoadedAnalysis {
    public constructor(
        public readonly encounter: Encounter,
        public readonly queueItems: readonly QueueItem[],
        public readonly progress: EncounterProgress,
        public readonly readiness: EncounterReadiness,
        public readonly transcription: Transcription | null,
        public readonly attachedPatient: AttachedPatient,
        public readonly isAudioDestroyed: boolean,
    ) {}
}
