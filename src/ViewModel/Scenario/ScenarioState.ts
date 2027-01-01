import type { ObservableObject } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import {
    IngestJournal,
    Ingestor,
    type IngestProgress,
    type Pack,
    PackLocation,
    PackReader,
    RunEraser,
    TherapistEnroller,
    type TherapistSample,
} from '@/Scenario';
import { ScenarioPresenter } from '@/ViewModel/Scenario/ScenarioPresenter';
import { PackSnapshot } from '@/ViewModel/Scenario/Value/PackSnapshot';
import { PackStorage } from '@/ViewModel/Scenario/Value/PackStorage';
import type { ScenarioPackView } from '@/ViewModel/Scenario/Value/ScenarioPackView';
import type { ScenarioProgressView } from '@/ViewModel/Scenario/Value/ScenarioProgressView';
import { ScenarioRunPhase } from '@/ViewModel/Scenario/Value/ScenarioRunPhase';
import type { ScreenLoad } from '../ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '../ScreenLoad/ScreenLoadState';

/**
 * ScenarioState - the pack loader screen: reads the pushed pack and the
 * ingestion journal, runs the guest-batch ingestion through Ingestor
 * (one session at a time, pausing at the next session boundary) and publishes
 * the progress of the session being encrypted.
 */
export class ScenarioState {
    public readonly view$: ObservableObject<ScreenLoad<ScenarioPackView>>;

    private readonly loadState = new ScreenLoadState<ScenarioPackView>();

    private pack: Pack | null = null;
    private ingestedSessionIds: ReadonlySet<string> = new Set();
    private enrollment: Promise<void> | null = null;
    private isTherapistEnrolled = false;
    private isTherapistEnrolling = false;
    private phase = ScenarioRunPhase.Idle;
    private progress: ScenarioProgressView | null = null;
    private failureMessage: string | null = null;
    private lastGuestId: string | null = null;

    public constructor(
        private readonly storage: PackStorage,
        private readonly ingestor: Ingestor,
        private readonly therapistEnroller: TherapistEnroller,
        private readonly presenter: ScenarioPresenter,
        private readonly logger: AppLogger,
    ) {
        this.view$ = this.loadState.load$;
    }

    public async dispose(): Promise<void> {
        if (this.phase === ScenarioRunPhase.Running) {
            this.ingestor.pause();
        }
    }

    public async enrollTherapist(): Promise<void> {
        await this.enrollPackTherapist();
    }

    public async ingestAll(): Promise<void> {
        await this.runIngestion(null);
    }

    public async ingestGuest(guestId: string): Promise<void> {
        await this.runIngestion(guestId);
    }

    /** Wipes what the previous run produced, then reads the pack again: every
     * guest goes back to its remaining sessions. */
    public async resetData(): Promise<void> {
        if (this.phase === ScenarioRunPhase.Running) {
            return;
        }
        try {
            await this.storage.runEraser.erase();
            this.logger.info('[ScenarioState] scenario data reset');
        } catch (error: unknown) {
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] reset failed', { message: this.failureMessage });
            this.publishView();

            return;
        }
        await this.load();
    }

    public async load(): Promise<void> {
        if (this.phase === ScenarioRunPhase.Running && this.pack !== null) {
            return;
        }
        this.failureMessage = null;
        this.phase = ScenarioRunPhase.Idle;
        this.progress = null;
        this.loadState.showLoading();
        try {
            this.pack = await this.storage.reader.read();
            if (this.pack === null) {
                this.publishView();

                return;
            }
            this.ingestedSessionIds = await this.storage.journal.getSessionIds();
            this.logger.debug('[ScenarioState] pack loaded', {
                packId: this.pack.packId,
                nbGuests: this.pack.guests.length,
            });
        } catch (error: unknown) {
            this.pack = null;
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] load failed', { message: this.failureMessage });
            this.publishView();

            return;
        }
        this.publishView();
        void this.enrollPackTherapist();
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
            const onProgress = (progress: IngestProgress): void => {
                this.progress = this.presenter.getProgressView(progress);
                this.publishView();
            };
            const result =
                guestId === null
                    ? await this.ingestor.ingestAll(pack, onProgress)
                    : await this.ingestor.ingestGuest(pack, guestId, onProgress);
            this.ingestedSessionIds = await this.storage.journal.getSessionIds();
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

    /** At most one enrollment in flight: a reload or the enroll action joins it. */
    private async enrollPackTherapist(): Promise<void> {
        const sample = this.pack?.practitionerSample ?? null;
        if (sample === null) {
            return;
        }
        this.enrollment = this.enrollment ?? this.runEnrollment(sample);
        await this.enrollment;
    }

    /** Enrolls the pack's practitioner voice after the view is published: its
     * windows queue behind the pipeline jobs on the shared native worker. */
    private async runEnrollment(sample: TherapistSample): Promise<void> {
        this.failureMessage = null;
        this.isTherapistEnrolling = true;
        this.publishView();
        const startedAt = Date.now();
        try {
            await this.therapistEnroller.enroll(sample.file);
            this.isTherapistEnrolled = await this.therapistEnroller.isEnrolled();
            this.logger.info('[ScenarioState] therapist voice enrolled from the pack sample', {
                enrollMs: Date.now() - startedAt,
            });
        } catch (error: unknown) {
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] therapist enrollment failed', { message: this.failureMessage });
        }
        this.isTherapistEnrolling = false;
        this.enrollment = null;
        this.publishView();
    }

    private getView(): ScenarioPackView {
        const directory = this.storage.location.getDirectoryPath();
        if (this.pack === null) {
            return this.presenter.getMissingPackView(directory, this.failureMessage);
        }

        return this.presenter.getPackView(
            directory,
            new PackSnapshot(
                this.pack,
                this.ingestedSessionIds,
                this.isTherapistEnrolled,
                this.isTherapistEnrolling,
                this.phase,
                this.progress,
                this.failureMessage,
            ),
        );
    }

    private publishView(): void {
        this.loadState.showReady(this.getView());
    }
}

Container.register(
    ScenarioState,
    () =>
        new ScenarioState(
            new PackStorage(
                Container.get(PackReader),
                Container.get(PackLocation),
                Container.get(IngestJournal),
                Container.get(RunEraser),
            ),
            Container.get(Ingestor),
            Container.get(TherapistEnroller),
            Container.get(ScenarioPresenter),
            Container.get(AppLogger),
        ),
);
