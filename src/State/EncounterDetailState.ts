import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { Encounter } from '@/Entity';
import { EncounterNotFound } from '@/Exception';
import { PipelineLifecycle, EncounterProcessingStatus, EncounterProcessingStatusKind } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { EncounterDetailSnapshot } from './EncounterDetailSnapshot';

/**
 * EncounterDetailState – ViewModel for the encounter fiche: loads the
 * Encounter, its Transcription and the queue state from the local database
 * and exposes the domain data to the screen. The wording and the domain-to-
 * screen mapping live in EncounterDetailDisplay, not here.
 */
export class EncounterDetailState {
    // Starts as loading: the fiche has no content until the first load resolves.
    public readonly snapshot$ = observable(EncounterDetailSnapshot.createLoading());

    private stopRefreshing: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly encounterRepository: EncounterRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly pipelineLifecycle: PipelineLifecycle,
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

    /** While the fiche is open, a finished pass rereads the queue (and the
     * transcript it wrote) silently: no loading flash, the fiche follows the
     * processing without being reopened. */
    private listenForProcessingFinished(uuid: string): void {
        this.stopRefreshing?.();
        this.stopRefreshing = this.pipelineLifecycle.onProcessingFinished(() => {
            void this.refresh(uuid, false);
        });
    }

    private async refresh(uuid: string, isLoading: boolean): Promise<void> {
        this.snapshot$.isLoading.set(isLoading);
        this.snapshot$.error.set(null);

        try {
            const encounter = await this.encounterRepository.findOne({ uuid });
            if (encounter === null) {
                throw new EncounterNotFound(uuid);
            }
            const transcription = await this.encounterRepository.findTranscriptionOf(encounter);
            const speechTurns = transcription?.getSpeechTurns() ?? [];
            // The queue decides the state, never the presence of a transcript
            // row: the asr step writes it window by window.
            const queueItems = await this.queueItemRepository.findByEncounter(uuid);
            const queueStatus = EncounterProcessingStatus.fromQueueItems(queueItems).kind;

            this.snapshot$.set(new EncounterDetailSnapshot(encounter, speechTurns, queueStatus));
            this.logger.debug('[EncounterDetailState] loaded', {
                uuid,
                nbSpeechTurns: speechTurns.length,
                queueStatus,
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            this.snapshot$.error.set(message);
            this.logger.error('[EncounterDetailState] load failed', { uuid, message });
        } finally {
            this.snapshot$.isLoading.set(false);
        }
    }
}

Container.register(
    EncounterDetailState,
    () =>
        new EncounterDetailState(
            Container.get(AppLogger),
            Container.get(EncounterRepository),
            Container.get(QueueItemRepository),
            Container.get(PipelineLifecycle),
        ),
);
