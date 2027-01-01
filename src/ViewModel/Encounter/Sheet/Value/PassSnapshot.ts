import type { EncounterProgress, WaitReason } from '@/Pipeline';
import type { EncounterSummaryJobState } from './EncounterJobStatus';

/** Where the background pass stands for one encounter: its summary job, the
 * reason it holds, the device charge and the live progress while it is queued. */
export class PassSnapshot {
    public constructor(
        public readonly summaryJob: EncounterSummaryJobState,
        public readonly waitReason: WaitReason | null,
        public readonly isCharging: boolean,
        /** The live progress while the encounter is queued, null otherwise. */
        public readonly progress: EncounterProgress | null,
    ) {}
}
