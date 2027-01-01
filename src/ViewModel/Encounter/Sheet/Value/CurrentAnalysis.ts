import type { PipelineActivityReading } from '@/Pipeline';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import type { LoadedEncounter } from './LoadedEncounter';
import { CurrentPass } from './CurrentPass';
import { QueuePosition } from './QueuePosition';

/**
 * CurrentAnalysis - where the encounter's background analysis stands right
 * now: what is ready to read, whether the encrypted audio is still on disk,
 * whether a voice waits for the therapist, and why the pass holds.
 */
export class CurrentAnalysis {
    public static fromLoaded(
        loaded: LoadedEncounter,
        queueContent: QueueContent,
        activityReading: PipelineActivityReading,
    ): CurrentAnalysis {
        const queueReading = QueuePosition.fromQueue(queueContent, loaded.encounter.getUuid());

        return new CurrentAnalysis(
            loaded.queue.readiness.isReadable,
            loaded.queue.readiness.isVoiceMeasured,
            loaded.queue.readiness.isSummaryWritten,
            loaded.queue.isAudioDestroyed,
            loaded.needsVoiceConfirmation,
            loaded.speechTurns.length > 0,
            new CurrentPass(
                loaded.queue.summaryJob,
                queueReading.waitReason,
                activityReading.lastDeviceState?.isCharging === true,
                queueReading.progress,
            ),
        );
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
        public readonly pass: CurrentPass,
    ) {}
}
