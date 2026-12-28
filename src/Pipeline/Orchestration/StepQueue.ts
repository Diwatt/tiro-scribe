import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import type { Transcription } from '@/Entity/Transcription';
import { TranscriptionTiming } from '@/Entity/Value/TranscriptionTiming';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { TherapistRepository } from '@/Repository/TherapistRepository';
import type { Step } from '../Step';
import { StepGraph } from './StepGraph';
import { ProcessingProfile } from './Value/ProcessingProfile';

/**
 * StepQueue - creates the QueueItem of every registered step for an
 * encounter, idempotently (one item per encounter+step, unique index), and
 * backfills existing encounters so a step added later gets its item too. The
 * record step has no item: the recorder owns its own state. Steps and their
 * cursor jobs come from the injected StepGraph — the queue knows no step
 * The execution mode written on each item comes from the injected
 * ProcessingProfile (plan § 3): one source of truth per item, the throttle
 * applies it. The invalidation walk (model-version change, corrupted output)
 * lives in StepInvalidator.
 */
export class StepQueue {
    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly therapistRepository: TherapistRepository,
        private readonly profile: ProcessingProfile,
    ) {}

    public async ensureQueueForEncounter(encounter: Encounter): Promise<void> {
        const existingTranscription = await this.encounterRepository.findTranscription(encounter);
        const transcriptionStamp =
            existingTranscription == null ? null : StepQueue.getModelStampOf(existingTranscription);

        for (const step of this.graph.getSteps()) {
            const existing = await this.queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step.key);
            if (existing != null) {
                continue;
            }
            const mode = await this.getModeOf(step);
            if (mode == null) {
                continue;
            }
            const item = QueueItem.createForStep(
                encounter.getUuid(),
                encounter.getEncryptedAudioPaths()[0] ?? '',
                step.key,
                step.cursorUnit,
                mode,
            );
            // What this step already persisted for the encounter: the item is
            // born on that cursor and the step replays only the rest of the stream.
            const persistedCursor = await step.getPersistedCursorOf(encounter);
            if (persistedCursor > 0) {
                item.setProcessingOffset(persistedCursor);
                item.setModelVersion(step.modelVersion);
            }
            // An already-transcribed encounter never re-runs its already-covered
            // steps: only an invalidation (which replaces the whole transcript)
            // replays them — pre-pipeline turns never mix with new ones.
            if (transcriptionStamp != null && step.isCoveredByExistingTranscription) {
                item.setStatus(QueueItemStatus.Completed);
                item.setModelVersion(transcriptionStamp);
            }
            await this.queueItemRepository.persist(item);
        }
    }

    /** Creates the missing items of every registered step for every encounter:
     * the startup backfill that lets a step added after a session was processed
     * run on it, without touching what other steps already produced. */
    public async ensureQueueForEveryEncounter(): Promise<void> {
        const encounters = await this.encounterRepository.listAll();
        for (const encounter of encounters) {
            await this.ensureQueueForEncounter(encounter);
        }
    }

    /** The execution mode of a new item: the therapist timing, except a step
     * the therapist disabled - no item means no run, and the backfill recreates
     * it once re-enabled. A missing therapist row (pre-onboarding boot) keeps
     * the profile default. */
    private async getModeOf(step: Step): Promise<ExecutionMode | null> {
        const therapist = await this.therapistRepository.findCurrent();
        if (therapist == null) {
            return this.profile.getModeOf(step.key);
        }
        if (!step.isEnabledFor(therapist)) {
            return null;
        }
        const timing = therapist.getProcessingTiming() as TranscriptionTiming;
        if (timing === TranscriptionTiming.Charging || timing === TranscriptionTiming.ChargingAtNight) {
            return ExecutionMode.OnCharge;
        }

        return this.profile.getModeOf(step.key);
    }

    /** The artifact stamp of a completed transcription (or a placeholder when
     * the row carries no identity). */
    private static getModelStampOf(transcription: Transcription): string {
        const modelName = transcription.getModelName();
        const modelVersion = transcription.getModelVersion();

        return modelName !== '' && modelVersion !== '' ? `${modelName}@${modelVersion}` : 'unknown@unknown';
    }
}

Container.register(
    StepQueue,
    () =>
        new StepQueue(
            Container.get(StepGraph),
            Container.get(QueueItemRepository),
            Container.get(EncounterRepository),
            Container.get(TherapistRepository),
            Container.get(ProcessingProfile),
        ),
);
