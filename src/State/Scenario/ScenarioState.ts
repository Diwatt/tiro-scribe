import type { Observable } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import {
    ScenarioEmbeddingPreparer,
    ScenarioIngestJournal,
    type ScenarioIngestProgress,
    ScenarioIngestor,
    ScenarioPackLocation,
    ScenarioPackReader,
    type ScenarioPack,
    ScenarioTherapistEnroller,
} from '@/Scenario';
import {
    type ScenarioLoaderView,
    ScenarioFormatter,
    type ScenarioProgressReading,
    ScenarioRunPhase,
} from '@/ViewData/Scenario';
import { ScenarioLoaderSnapshot } from './Value/ScenarioLoaderSnapshot';

/**
 * ScenarioState - the pack loader screen: reads the pushed pack and the
 * ingestion journal, runs the guest-batch ingestion through ScenarioIngestor
 * (one session at a time, pausing at the next session boundary) and keeps
 * the progress line in step with the pipeline.
 */
export class ScenarioState {
    public readonly snapshot$: Observable<ScenarioLoaderSnapshot> = observable(ScenarioLoaderSnapshot.createLoading());

    private pack: ScenarioPack | null = null;
    private ingestedSessionIds: ReadonlySet<string> = new Set();
    private isTherapistEnrolled = false;
    private phase = ScenarioRunPhase.Idle;
    private progress: ScenarioProgressReading | null = null;
    private failureMessage: string | null = null;
    private lastGuestId: string | null = null;

    public constructor(
        private readonly packReader: ScenarioPackReader,
        private readonly packLocation: ScenarioPackLocation,
        private readonly journal: ScenarioIngestJournal,
        private readonly ingestor: ScenarioIngestor,
        private readonly therapistEnroller: ScenarioTherapistEnroller,
        private readonly embeddingPreparer: ScenarioEmbeddingPreparer,
        private readonly formatter: ScenarioFormatter,
        private readonly logger: AppLogger,
    ) {}

    public async dispose(): Promise<void> {
        if (this.phase === ScenarioRunPhase.Running) {
            this.ingestor.pause();
        }
    }

    public async enrollTherapist(): Promise<void> {
        const sample = this.pack?.practitionerSample ?? null;
        if (sample === null) {
            return;
        }
        try {
            this.failureMessage = null;
            await this.therapistEnroller.enroll(sample.file);
            this.isTherapistEnrolled = await this.therapistEnroller.isEnrolled();
            this.logger.info('[ScenarioState] therapist voice enrolled from the pack sample');
        } catch (error: unknown) {
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] therapist enrollment failed', { message: this.failureMessage });
        }
        this.publishView();
    }

    public async ingestAll(): Promise<void> {
        await this.runIngestion(null);
    }

    public async ingestGuest(guestId: string): Promise<void> {
        await this.runIngestion(guestId);
    }

    public async load(): Promise<void> {
        if (this.phase === ScenarioRunPhase.Running && this.pack !== null) {
            return;
        }
        this.failureMessage = null;
        this.phase = ScenarioRunPhase.Idle;
        this.progress = null;
        this.snapshot$.set(ScenarioLoaderSnapshot.createLoading());
        try {
            this.pack = await this.packReader.read();
            if (this.pack === null) {
                this.publishView();

                return;
            }
            this.ingestedSessionIds = await this.journal.read();
            this.isTherapistEnrolled = await this.therapistEnroller.isEnrolled();
            this.logger.debug('[ScenarioState] pack loaded', {
                packId: this.pack.packId,
                nbGuests: this.pack.guests.length,
            });
        } catch (error: unknown) {
            this.pack = null;
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] load failed', { message: this.failureMessage });
        }
        this.publishView();
    }

    public async togglePause(): Promise<void> {
        if (this.phase === ScenarioRunPhase.Running) {
            this.ingestor.pause();

            return;
        }
        if (this.phase === ScenarioRunPhase.Paused) {
            await this.runIngestion(this.lastGuestId);
        }
    }

    private async runIngestion(guestId: string | null): Promise<void> {
        const pack = this.pack;
        if (pack === null || this.phase === ScenarioRunPhase.Running) {
            return;
        }
        this.lastGuestId = guestId;
        this.phase = ScenarioRunPhase.Running;
        this.ingestor.resume();
        this.failureMessage = null;
        this.progress = null;
        this.publishView();
        try {
            await this.embeddingPreparer.prepare();
            const onProgress = (progress: ScenarioIngestProgress): void => {
                this.progress = this.formatter.getProgressReading(progress);
                this.publishView();
            };
            const result =
                guestId === null
                    ? await this.ingestor.ingestAll(pack, onProgress)
                    : await this.ingestor.ingestGuest(pack, guestId, onProgress);
            this.ingestedSessionIds = await this.journal.read();
            this.progress = null;
            this.phase = result.isPaused ? ScenarioRunPhase.Paused : ScenarioRunPhase.Done;
            this.logger.debug('[ScenarioState] ingestion ended', {
                guestId: guestId ?? 'all',
                isPaused: result.isPaused,
                nbIngestedSessions: result.nbIngestedSessions,
            });
        } catch (error: unknown) {
            this.progress = null;
            this.phase = ScenarioRunPhase.Idle;
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] ingestion failed', {
                guestId: guestId ?? 'all',
                message: this.failureMessage,
            });
        }
        this.publishView();
    }

    private getView(): ScenarioLoaderView {
        const directory = this.packLocation.getDirectoryPath();
        if (this.pack === null) {
            return this.formatter.getMissingPackView(directory, this.failureMessage);
        }

        return this.formatter.getPackView(
            directory,
            this.pack,
            this.ingestedSessionIds,
            this.isTherapistEnrolled,
            this.phase,
            this.progress,
            this.failureMessage,
        );
    }

    private publishView(): void {
        this.snapshot$.set(new ScenarioLoaderSnapshot(this.getView(), false));
    }
}

Container.register(
    ScenarioState,
    () =>
        new ScenarioState(
            Container.get(ScenarioPackReader),
            Container.get(ScenarioPackLocation),
            Container.get(ScenarioIngestJournal),
            Container.get(ScenarioIngestor),
            Container.get(ScenarioTherapistEnroller),
            Container.get(ScenarioEmbeddingPreparer),
            Container.get(ScenarioFormatter),
            Container.get(AppLogger),
        ),
);
