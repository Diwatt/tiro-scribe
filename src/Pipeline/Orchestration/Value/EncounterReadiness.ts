import type { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';

/**
 * EncounterReadiness - what the therapist may already read of an encounter,
 * read from its queue items: the transcript and its speakers make it readable,
 * the voice measurement and the queued summary complete it. The presence of a
 * Transcription row proves nothing: the ASR writes it segment by segment.
 */
export class EncounterReadiness {
    /** The steps that must be whole before the encounter opens on its transcript. */
    public static readonly READABLE_STEPS: readonly StepKey[] = [StepKey.Asr, StepKey.SpeakerAttribution];

    private constructor(
        private readonly isComplete: boolean,
        public readonly isVoiceMeasured: boolean,
        /** A summary is complete, or none was queued: nothing awaits the summary. */
        public readonly isSummaryWritten: boolean,
    ) {}

    public static fromQueueItems(items: readonly QueueItem[]): EncounterReadiness {
        const isComplete = EncounterReadiness.READABLE_STEPS.every((step) =>
            EncounterReadiness.isStepComplete(items, step),
        );
        const summaryItem = items.find((item) => item.getStep() === StepKey.EncounterSummary);
        const isSummaryWritten =
            summaryItem === undefined || summaryItem.getStatus() === QueueItemStatus.Completed;

        return new EncounterReadiness(
            isComplete,
            EncounterReadiness.isStepComplete(items, StepKey.Prosody),
            isSummaryWritten,
        );
    }

    public static isStepComplete(items: readonly QueueItem[], step: StepKey): boolean {
        return items.some((item) => item.getStep() === step && item.getStatus() === QueueItemStatus.Completed);
    }

    public get isReadable(): boolean {
        return this.isComplete;
    }

    /** True once the voice is measured and no summary awaits: nothing of the analysis is left. */
    public get isAnalysisComplete(): boolean {
        return this.isVoiceMeasured && this.isSummaryWritten;
    }
}
