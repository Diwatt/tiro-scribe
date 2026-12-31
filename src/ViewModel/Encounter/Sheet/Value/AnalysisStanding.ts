import type { EncounterProgress, PipelineActivityReading, WaitReason } from '@/Pipeline';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { QueuedEncounterProgress } from '@/ViewModel/Queue/Value/QueuedEncounterProgress';
import type { EncounterSummaryJobState } from './EncounterJobStatus';
import type { LoadedEncounter } from './LoadedEncounter';

/**
 * AnalysisStanding - where the encounter's background analysis stands right
 * now: what is ready to read, whether the encrypted audio is still on disk,
 * whether a voice waits for the therapist, and why the pass holds.
 */
export class AnalysisStanding {
    public static fromLoaded(
        loaded: LoadedEncounter,
        queueContent: QueueContent,
        activityReading: PipelineActivityReading,
    ): AnalysisStanding {
        const isInQueue =
            queueContent.running?.encounter.getUuid() === loaded.encounter.getUuid() ||
            queueContent.waiting.some((entry) => entry.encounter.getUuid() === loaded.encounter.getUuid());
        let waitReason: WaitReason | null = null;
        if (isInQueue) {
            waitReason = queueContent.waitReason;
        }
        const queued = AnalysisStanding.getQueued(queueContent, loaded.encounter.getUuid());
        const isCharging = activityReading.lastDeviceState?.isCharging === true;

        return new AnalysisStanding(
            loaded.queue.readiness.isReadable,
            loaded.queue.readiness.isVoiceMeasured,
            loaded.queue.readiness.isSummaryWritten,
            loaded.queue.isAudioDestroyed,
            loaded.needsVoiceConfirmation,
            loaded.speechTurns.length > 0,
            loaded.queue.summaryJob,
            waitReason,
            isCharging,
            queued?.progress ?? null,
        );
    }

    private static getQueued(queueContent: QueueContent, encounterUuid: string): QueuedEncounterProgress | null {
        if (queueContent.running?.encounter.getUuid() === encounterUuid) {
            return queueContent.running;
        }

        return queueContent.waiting.find((entry) => entry.encounter.getUuid() === encounterUuid) ?? null;
    }

    public constructor(
        /** Text and speakers are whole: the encounter sheet opens on the transcript. */
        public readonly isReadable: boolean,
        public readonly isVoiceMeasured: boolean,
        /** A summary is complete, or none was queued: nothing awaits the summary. */
        public readonly isSummaryWritten: boolean,
        public readonly isAudioDestroyed: boolean,
        public readonly needsVoiceConfirmation: boolean,
        public readonly hasSpeech: boolean,
        public readonly summaryJob: EncounterSummaryJobState,
        public readonly waitReason: WaitReason | null,
        public readonly isCharging: boolean,
        /** The live progress while the encounter is queued, null otherwise. */
        public readonly progress: EncounterProgress | null,
    ) {}
}
