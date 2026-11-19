import type { Encounter } from '@/Entity/Encounter';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import type { StepKey } from '@/Entity/StepKey';
import type { Transcription } from '@/Entity/Transcription';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { ProcessingProfile } from './ProcessingProfile';
import type { StepGraph } from './StepGraph';

/**
 * StepQueue - creates the QueueItem of every registered step for an
 * encounter, idempotently (one item per encounter+step, unique index), and
 * backfills existing encounters so a step added later gets its item too. The
 * record step has no item: the recorder owns its own state. Steps and their
 * cursor units come from the injected StepGraph — the queue knows no step
 * by name. The execution mode written on each item comes from the injected
 * ProcessingProfile (plan § 3): one source of truth per item, the budget
 * applies it. Owns the invalidation reset: a model-version change rewinds the
 * changed step and every declared descendant.
 */
export class StepQueue {
    public constructor(
        private readonly graph: StepGraph,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly profile: ProcessingProfile,
    ) {}

    public async ensureQueueForEncounter(encounter: Encounter): Promise<void> {
        const existingTranscription = await this.encounterRepository.findTranscriptionOf(encounter);
        const transcriptionStamp =
            existingTranscription == null ? null : StepQueue.getModelStampOf(existingTranscription);

        for (const step of this.graph.getSteps()) {
            const existing = await this.queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step.key);
            if (existing != null) {
                continue;
            }
            const item = QueueItem.createForStep(
                encounter.getUuid(),
                encounter.getEncryptedAudioPaths()[0] ?? '',
                step.key,
                step.cursorUnit,
                this.profile.getModeOf(step.key),
            );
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

    /** The artifact stamp of a pre-pipeline transcript (or a placeholder when
     * the row carries no identity). */
    private static getModelStampOf(transcription: Transcription): string {
        const modelName = transcription.getModelName();
        const modelVersion = transcription.getModelVersion();

        return modelName !== '' && modelVersion !== '' ? `${modelName}@${modelVersion}` : 'unknown@unknown';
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

    /** Rewinds one step, its declared descendants and the upstream steps that
     * produced nothing (a chain that produced nothing is rebuilt from the source of truth,
     * a fully produced one keeps its upstream output): each touched step clears
     * its persisted output, every touched item goes back to a zero cursor
     * without consumed retries, in one flush. */
    public async invalidateStep(encounterId: string, step: StepKey): Promise<void> {
        const toReset = await this.getStepsToRewind(encounterId, step);
        for (const key of toReset) {
            const stepToReset = this.graph.getStep(key);
            if (stepToReset == null) {
                continue;
            }
            await stepToReset.clearOutput(encounterId);
        }
        for (const key of toReset) {
            const item = await this.queueItemRepository.findByEncounterAndStep(encounterId, key);
            if (item == null) {
                continue;
            }
            item.setStatus(QueueItemStatus.Pending);
            item.setProcessingOffset(0);
            item.setNbRetries(0);
            item.setErrorMessage('');
            item.setModelVersion('');
        }
        await this.queueItemRepository.getEntityManager().flush();
    }

    /** The step plus its descendants, plus the declared ancestors walked back
     * only while they produced nothing (a chain that produced nothing is rebuilt from the
     * source of truth, a produced one keeps its upstream output). */
    private async getStepsToRewind(encounterId: string, key: StepKey): Promise<readonly StepKey[]> {
        const toReset = new Set<StepKey>(this.graph.computeStepsToReset(key));
        const pendingUpstream: StepKey[] = [...(this.graph.getStep(key)?.dependsOn ?? [])];
        while (pendingUpstream.length > 0) {
            const upstream = pendingUpstream.shift() as StepKey;
            if (toReset.has(upstream)) {
                continue;
            }
            const upstreamStep = this.graph.getStep(upstream);
            if (upstreamStep == null || (await upstreamStep.hasPersistedOutput(encounterId))) {
                continue; // produced: its output stays, and so does everything behind it
            }
            toReset.add(upstream);
            pendingUpstream.push(...(upstreamStep.dependsOn ?? []));
        }

        return [...toReset];
    }
}
