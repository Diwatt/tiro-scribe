import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { StepKey } from '@/Entity/Value/StepKey';
import { EncounterNotFoundException } from '@/Exception';
import {
    EncounterProcessingStatus,
    EncounterProsodyComparator,
    PipelineLifecycle,
    ProsodyMeasure,
    VoiceHistoryLoader,
} from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterScreenSnapshot } from './Value/EncounterScreenSnapshot';

/**
 * EncounterScreenState – ViewModel for the encounter fiche: loads the
 * Encounter, its Transcription, its prosody report and the queue state from the local database
 * and exposes the domain data to the screen. The wording and the domain-to-
 * screen mapping live in EncounterScreenFormatter, not here.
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
        private readonly voiceHistoryLoader: VoiceHistoryLoader,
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
            const item = await this.getSummaryItemOf(uuid);
            if (item !== null) {
                await this.queueItemRepository.persist(item);
            }
            this.pipelineLifecycle.requestProcessing();
            await this.refresh(uuid, false);
        } catch (error: unknown) {
            this.publishFailure('[EncounterScreenState] summary demand failed', uuid, error);
        }
    }

    private static getMessageOf(error: unknown): string {
        return error instanceof Error ? error.message : String(error);
    }

    private async getPatientMemorableLabelOf(encounter: Encounter): Promise<string | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }
        const patient = await this.patientRepository.findOne({ uuid: patientId });

        return patient?.getMemorableLabel() ?? null;
    }

    private async getPatientRankOf(encounter: Encounter): Promise<number | null> {
        const patientId = encounter.getPatientId();
        if (patientId === null) {
            return null;
        }

        return this.patientRepository.getCreationRankOf(patientId);
    }

    private async getSnapshotOf(uuid: string): Promise<EncounterScreenSnapshot> {
        const encounter = await this.encounterRepository.findOne({ uuid });
        if (encounter === null) {
            throw new EncounterNotFoundException(uuid);
        }
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const summary = await this.encounterRepository.findEncounterSummary(uuid);
        // The queue decides the state, never the presence of a transcript
        // row: the asr step writes it segment by segment.
        const queueItems = await this.queueItemRepository.findByEncounter(uuid);
        const queueStatus = EncounterProcessingStatus.fromQueueItems(queueItems).kind;
        const rank = await this.encounterRepository.getRankForPatient(encounter);
        const patientRank = await this.getPatientRankOf(encounter);
        const patientMemorableLabel = await this.getPatientMemorableLabelOf(encounter);
        const prosody = await this.loadOptional('prosody', encounter, () => this.prosodyComparator.compare(encounter));
        const voiceHistory = await this.loadOptional('voice history', encounter, () =>
            this.voiceHistoryLoader.load(encounter, ProsodyMeasure.HABIT_MONITORED_MEASURES),
        );

        return new EncounterScreenSnapshot(
            encounter,
            transcription?.getSpeechTurns() ?? [],
            summary,
            queueStatus,
            rank,
            patientRank,
            false,
            null,
            prosody,
            voiceHistory,
            patientMemorableLabel,
        );
    }

    private async getSummaryItemOf(uuid: string): Promise<QueueItem | null> {
        const existing = await this.queueItemRepository.findByEncounterAndStep(uuid, StepKey.EncounterSummary);
        if (existing === null) {
            const encounter = await this.encounterRepository.findOne({ uuid });
            if (encounter === null) {
                throw new EncounterNotFoundException(uuid);
            }

            return QueueItem.createForStep(
                uuid,
                encounter.getEncryptedAudioPaths()[0] ?? '',
                StepKey.EncounterSummary,
                CursorUnit.BlockIndex,
                ExecutionMode.Now,
            );
        }
        if (existing.getStatus() === QueueItemStatus.Completed) {
            return null;
        }
        existing.setExecutionMode(ExecutionMode.Now);
        existing.setStatus(QueueItemStatus.Pending);
        existing.setNbRetries(0);
        existing.setErrorMessage('');

        return existing;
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

    /** A prosody or voice history that cannot be read leaves its section hidden, never the fiche in error. */
    private async loadOptional<T>(label: string, encounter: Encounter, loader: () => Promise<T>): Promise<T | null> {
        try {
            return await loader();
        } catch (error: unknown) {
            this.logger.warn(`[EncounterScreenState] ${label} unreadable`, {
                uuid: encounter.getUuid(),
                message: EncounterScreenState.getMessageOf(error),
            });

            return null;
        }
    }

    private publishFailure(label: string, uuid: string, error: unknown): void {
        const message = EncounterScreenState.getMessageOf(error);
        this.snapshot$.error.set(message);
        this.logger.error(label, { uuid, message });
    }

    private async refresh(uuid: string, isLoading: boolean): Promise<void> {
        this.snapshot$.isLoading.set(isLoading);
        this.snapshot$.error.set(null);

        try {
            const snapshot = await this.getSnapshotOf(uuid);
            this.snapshot$.set(snapshot);
            this.logger.debug('[EncounterScreenState] loaded', {
                uuid,
                nbSpeechTurns: snapshot.speechTurns.length,
                queueStatus: snapshot.queueStatus,
                hasSummary: snapshot.summary !== null,
                isSummaryComplete: snapshot.summary?.isComplete ?? false,
                nbProsodyMeasures: snapshot.prosody?.measures.length ?? 0,
            });
        } catch (error: unknown) {
            this.publishFailure('[EncounterScreenState] load failed', uuid, error);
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
            Container.get(VoiceHistoryLoader),
        ),
);
