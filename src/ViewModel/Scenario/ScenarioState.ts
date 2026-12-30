import type { ObservableObject } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import {
    ScenarioIngestJournal,
    ScenarioIngestor,
    type ScenarioIngestProgress,
    type ScenarioPack,
    ScenarioPackLocation,
    ScenarioPackReader,
    ScenarioRunEraser,
    ScenarioTherapistEnroller,
} from '@/Scenario';
import { ScenarioPresenter } from '@/ViewModel/Scenario/ScenarioPresenter';
import type { ScenarioLoaderView } from '@/ViewModel/Scenario/Value/ScenarioLoaderView';
import type { ScenarioProgressView } from '@/ViewModel/Scenario/Value/ScenarioProgressView';
import { ScenarioRunPhase } from '@/ViewModel/Scenario/Value/ScenarioRunPhase';
import type { ScreenLoad } from '../ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '../ScreenLoad/ScreenLoadState';

/**
 * ScenarioState - the pack loader screen: reads the pushed pack and the
 * ingestion journal, runs the guest-batch ingestion through ScenarioIngestor
 * (one session at a time, pausing at the next session boundary) and publishes
 * the progress of the session being encrypted.
 */
export class ScenarioState {
    public readonly view$: ObservableObject<ScreenLoad<ScenarioLoaderView>>;

    private readonly loadState = new ScreenLoadState<ScenarioLoaderView>();

    private pack: ScenarioPack | null = null;
    private ingestedSessionIds: ReadonlySet<string> = new Set();
    private isTherapistEnrolled = false;
    private phase = ScenarioRunPhase.Idle;
    private progress: ScenarioProgressView | null = null;
    private failureMessage: string | null = null;
    private lastGuestId: string | null = null;

    public constructor(
        private readonly packReader: ScenarioPackReader,
        private readonly packLocation: ScenarioPackLocation,
        private readonly journal: ScenarioIngestJournal,
        private readonly ingestor: ScenarioIngestor,
        private readonly therapistEnroller: ScenarioTherapistEnroller,
        private readonly presenter: ScenarioPresenter,
        private readonly runEraser: ScenarioRunEraser,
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
        const sample = this.pack?.practitionerSample ?? null;
        if (sample === null) {
            return;
        }
        await this.enrollPackTherapist();
        this.isTherapistEnrolled = await this.therapistEnroller.isEnrolled();
        this.publishView();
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
            await this.runEraser.erase();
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
            this.pack = await this.packReader.read();
            if (this.pack === null) {
                this.publishView();

                return;
            }
            this.ingestedSessionIds = await this.journal.read();
            await this.enrollPackTherapist();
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
            const onProgress = (progress: ScenarioIngestProgress): void => {
                this.progress = this.presenter.getProgressView(progress);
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

    /** The pack carries the practitioner's voice: the reference is enrolled
     * from that sample, never from the onboarding capture of another voice. */
    private async enrollPackTherapist(): Promise<void> {
        const sample = this.pack?.practitionerSample ?? null;
        if (sample === null) {
            return;
        }
        try {
            this.failureMessage = null;
            await this.therapistEnroller.enroll(sample.file);
            this.logger.info('[ScenarioState] therapist voice enrolled from the pack sample');
        } catch (error: unknown) {
            this.failureMessage = ErrorMessage.describe(error);
            this.logger.error('[ScenarioState] therapist enrollment failed', { message: this.failureMessage });
        }
    }

    private getView(): ScenarioLoaderView {
        const directory = this.packLocation.getDirectoryPath();
        if (this.pack === null) {
            return this.presenter.getMissingPackView(directory, this.failureMessage);
        }

        return this.presenter.getPackView(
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
        this.loadState.showReady(this.getView());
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
            Container.get(ScenarioPresenter),
            Container.get(ScenarioRunEraser),
            Container.get(AppLogger),
        ),
);
