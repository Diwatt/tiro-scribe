import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { CursorUnit } from '@/Entity/CursorUnit';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { StepKey } from '@/Entity/StepKey';
import { EncounterNotFoundException } from '@/Exception';
import type { Encounter } from '@/Entity';
import {
    EncounterProcessingStatus,
    EncounterProsodyComparator,
    type EncounterProsodyComparison,
    PipelineLifecycle,
} from '@/Pipeline';
import { PatientRepository } from '@/Repository/PatientRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterScreenSnapshot } from './EncounterScreenSnapshot';

/**
 * EncounterScreenState – ViewModel for the encounter fiche: loads the
 * Encounter, its Transcription, its prosody report and the queue state from the local database
 * and exposes the domain data to the screen. The wording and the domain-to-
 * screen mapping live in EncounterScreenDisplay, not here.
 */
export class EncounterScreenState {
    // Starts as loading: the fiche has no content until the first load resolves.
    public readonly snapshot$ = observable(EncounterScreenSnapshot.createLoading());

    private stopRefreshing: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly prosodyComparator: EncounterProsodyComparator,
    ) {}

    public get isLoading(): boolean {
        return this.snapshot$.isLoading.get();
    }

    public async load(uuid: string): Promise<void> {
        await this.refresh(uuid, true);
        this.listenForProcessingFinished(uuid);
    }

    /** The fiche closes: the state stops listening to the pipeline (the
     * screen calls it when it unmounts). */
    public dispose(): void {
        this.stopRefreshing?.();
        this.stopRefreshing = null;
    }

    /** On-demand summary: the missing item is created with the Now pace, a
     * stuck one (failed retries, stale mode) goes back to pending with the
     * Now pace; the loop wakes and the fiche refreshes when the pass
     * finishes. Completed summaries are never touched. */
    public async requestSummaryNow(uuid: string): Promise<void> {
        try {
            const existing = await this.queueItemRepository.findByEncounterAndStep(uuid, StepKey.EncounterSummary);
            if (existing == null) {
                const encounter = await this.encounterRepository.findOne({ uuid });
                if (encounter == null) {
                    throw new EncounterNotFoundException(uuid);
                }
                const item = QueueItem.createForStep(
                    uuid,
                    encounter.getEncryptedAudioPaths()[0] ?? '',
                    StepKey.EncounterSummary,
                    CursorUnit.BlockIndex,
                    ExecutionMode.Now,
                );
                await this.queueItemRepository.persist(item);
            } else if (existing.getStatus() !== QueueItemStatus.Completed) {
                existing.setExecutionMode(ExecutionMode.Now);
                existing.setStatus(QueueItemStatus.Pending);
                existing.setNbRetries(0);
                existing.setErrorMessage('');
                await this.queueItemRepository.persist(existing);
            }
            this.pipelineLifecycle.requestProcessing();
            await this.refresh(uuid, false);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.snapshot$.error.set(message);
            this.logger.error('[EncounterScreenState] summary demand failed', { uuid, message });
        }
    }

    /** While the fiche is open, a finished pass rereads the queue (and the
     * transcript it wrote) silently: no loading flash, the fiche follows the
     * processing without being reopened. */
    private listenForProcessingFinished(uuid: string): void {
        this.stopRefreshing?.();
        this.stopRefreshing = this.pipelineLifecycle.onProcessingFinished(() => {
            void this.refresh(uuid, false);
        });
    }

    /** The patient's creation rank gives the pseudonym shared across the app; null without a patient. */
    private async getPatientRankOf(encounter: Encounter): Promise<number | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }

        return this.patientRepository.getCreationRankOf(patientId);
    }

    /** A prosody that cannot be read leaves the Voice tab unavailable, never the whole fiche in error. */
    private async loadProsody(encounter: Encounter): Promise<EncounterProsodyComparison | null> {
        try {
            return await this.prosodyComparator.compare(encounter);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.logger.warn('[EncounterScreenState] prosody unreadable', { uuid: encounter.getUuid(), message });

            return null;
        }
    }

    private async refresh(uuid: string, isLoading: boolean): Promise<void> {
        this.snapshot$.isLoading.set(isLoading);
        this.snapshot$.error.set(null);

        try {
            const encounter = await this.encounterRepository.findOne({ uuid });
            if (encounter === null) {
                throw new EncounterNotFoundException(uuid);
            }
            const transcription = await this.encounterRepository.findTranscription(encounter);
            const speechTurns = transcription?.getSpeechTurns() ?? [];
            const summary = await this.encounterRepository.findEncounterSummary(uuid);
            // The queue decides the state, never the presence of a transcript
            // row: the asr step writes it segment by segment.
            const queueItems = await this.queueItemRepository.findByEncounter(uuid);
            const queueStatus = EncounterProcessingStatus.fromQueueItems(queueItems).kind;
            const rank = await this.encounterRepository.getRankForPatient(encounter);
            const patientRank = await this.getPatientRankOf(encounter);
            const prosody = await this.loadProsody(encounter);

            this.snapshot$.set(
                new EncounterScreenSnapshot(
                    encounter,
                    speechTurns,
                    summary,
                    queueStatus,
                    rank,
                    patientRank,
                    false,
                    null,
                    prosody,
                ),
            );
            this.logger.debug('[EncounterScreenState] loaded', {
                uuid,
                nbSpeechTurns: speechTurns.length,
                queueStatus,
                hasSummary: summary !== null,
                isSummaryComplete: summary?.isComplete ?? false,
                nbProsodyMeasures: prosody?.measures.length ?? 0,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.snapshot$.error.set(message);
            this.logger.error('[EncounterScreenState] load failed', { uuid, message });
        } finally {
            this.snapshot$.isLoading.set(false);
        }
    }
}

Container.register(
    EncounterScreenState,
    () =>
        new EncounterScreenState(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(QueueItemRepository),
            Container.get(PipelineLifecycle),
            Container.get(EncounterProsodyComparator),
        ),
);
