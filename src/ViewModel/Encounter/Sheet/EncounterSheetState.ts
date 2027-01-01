import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { EncounterNotFoundException, ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { PipelineActivity, PipelineLifecycle, type ProsodyMeasureKind } from '@/Pipeline';
import { FailureNotifier } from '@/Service/FailureNotifier';
import { EncounterSheetLoader } from '@/ViewModel/Encounter/Sheet/EncounterSheetLoader';
import { SummaryRequester } from '@/ViewModel/Encounter/Sheet/SummaryRequester';
import { CurrentAnalysis } from '@/ViewModel/Encounter/Sheet/Value/CurrentAnalysis';
import { EncounterTab } from '@/ViewModel/Encounter/Sheet/Value/EncounterTab';
import type { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { type ProgressLine, ProgressLineAction } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import { SummaryVerdict } from '@/ViewModel/Encounter/Sheet/Value/SummaryVerdict';
import { VoiceVerdict } from '@/ViewModel/Encounter/Sheet/Value/VoiceVerdict';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { EncounterSheetPresenter } from './EncounterSheetPresenter';
import type { EncounterSheetView } from './Value/EncounterSheetView';
import { PipelineWatchCollection } from './Value/PipelineWatchCollection';
import { QueuePosition } from './Value/QueuePosition';

/**
 * EncounterSheetState - ViewModel of the encounter sheet: it loads the
 * encounter through EncounterSheetLoader, follows the queue and the pipeline
 * activity, and publishes the view the screen renders.
 */
export class EncounterSheetState {
    public readonly view$: ObservableObject<ScreenLoad<EncounterSheetView>>;
    public readonly selectedTab$: Observable<EncounterTab> = observable(EncounterTab.Transcript);
    public readonly selectedVoiceKind$: Observable<ProsodyMeasureKind | null> = observable<ProsodyMeasureKind | null>(
        null,
    );

    private readonly loadState = new ScreenLoadState<EncounterSheetView>();
    private stopRefreshing: (() => void) | null = null;
    private encounterUuid: string | null = null;
    private focusStartMs = Number.NaN;
    private loaded: LoadedEncounter | null = null;
    private queuePosition: QueuePosition | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly failureNotice: FailureNotifier,
        private readonly loader: EncounterSheetLoader,
        private readonly summaryRequest: SummaryRequester,
        private readonly pipeline: PipelineWatchCollection,
        private readonly presenter: EncounterSheetPresenter,
    ) {
        this.view$ = this.loadState.load$;
    }

    public closeVoiceChange(): void {
        this.selectedVoiceKind$.set(null);
    }

    public async load(uuid: string, focusStartMs: number = Number.NaN): Promise<void> {
        this.encounterUuid = uuid;
        this.focusStartMs = focusStartMs;
        await this.refresh(uuid, true);
        if (this.loaded === null) {
            return;
        }
        this.listenForUpdates(uuid);
    }

    /** The screen closes: the state stops listening to the pipeline (the
     * screen calls it when it unmounts). */
    public dispose(): void {
        this.stopRefreshing?.();
        this.stopRefreshing = null;
        this.encounterUuid = null;
        this.focusStartMs = Number.NaN;
        this.loaded = null;
        this.queuePosition = null;
        this.selectedTab$.set(EncounterTab.Transcript);
        this.selectedVoiceKind$.set(null);
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public openExport(): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.ENCOUNTER_EXPORT, { encounterUuid });
    }

    public openNotes(): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.ENCOUNTER_NOTE, { encounterUuid });
    }

    /** The patient pill of the heading opens the subject's sheet when the encounter has one. */
    public openPatient(): void {
        const patient = this.loaded?.attributedPatient.patient ?? null;
        if (patient === null) {
            return;
        }
        this.appRouter.open(RoutePath.PATIENT, { patientUuid: patient.patientId });
    }

    /** The progress line leads to the voice identification or to the analysis follow-up. */
    public openProgressLine(line: ProgressLine): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        if (line.action === ProgressLineAction.OpenIdentification) {
            this.appRouter.open(RoutePath.IDENTIFICATION, { encounterUuid });

            return;
        }
        this.appRouter.open(RoutePath.ANALYSIS, { encounterUuid });
    }

    public openVoiceHistory(): void {
        const patient = this.loaded?.attributedPatient.patient ?? null;
        const encounterUuid = this.encounterUuid;
        if (patient === null || encounterUuid === null) {
            return;
        }
        this.appRouter.open(RoutePath.VOICE_HISTORY, { patientUuid: patient.patientId, encounterId: encounterUuid });
    }

    /** Opens the transcript on the first counted moment of the change read. */
    public openVoiceMoment(startMs: number): void {
        this.focusStartMs = startMs;
        this.selectTab(EncounterTab.Transcript);
        if (this.loaded !== null) {
            this.publishCurrentAnalysis();
        }
    }

    public async requestSummaryNow(): Promise<void> {
        const uuid = this.encounterUuid;
        if (uuid === null) {
            return;
        }
        try {
            await this.summaryRequest.request(uuid);
            await this.refresh(uuid, false);
        } catch (error: unknown) {
            this.logger.error('[EncounterSheetState] summary demand failed', {
                uuid,
                message: ErrorMessage.describe(error),
            });
            this.failureNotice.notify((Ll) => Ll.activity.error());
        }
    }

    public async retry(): Promise<void> {
        const uuid = this.encounterUuid;
        if (uuid === null) {
            return;
        }
        await this.load(uuid, this.focusStartMs);
    }

    public selectTab(tab: EncounterTab): void {
        this.selectedVoiceKind$.set(null);
        this.selectedTab$.set(tab);
    }

    public selectVoiceKind(kind: ProsodyMeasureKind): void {
        this.selectedVoiceKind$.set(kind);
    }

    private getCurrentAnalysis(loaded: LoadedEncounter): CurrentAnalysis {
        return CurrentAnalysis.fromLoaded(
            loaded,
            this.pipeline.queue.queue$.get(),
            this.pipeline.activity.getReading(),
        );
    }

    /** An encounter that no longer exists sends the therapist back with a notice;
     * any other failure goes to the global failure surface, then leaves the screen. */
    private handleLoadFailure(uuid: string, error: unknown): void {
        if (error instanceof EncounterNotFoundException) {
            this.logger.warn('[EncounterSheetState] encounter gone, leaving the screen', {
                uuid,
                message: ErrorMessage.describe(error),
            });
            this.failureNotice.notify((Ll) => Ll.encounterScreen.gone());
        } else {
            this.logger.error('[EncounterSheetState] load failed', {
                uuid,
                message: ErrorMessage.describe(error),
            });
            this.failureNotice.notify((Ll) => Ll.activity.error());
        }
        this.loadState.showFailed(this.presenter.getFailureMessage());
        this.appRouter.backOrHome();
    }

    /** While the screen is open, every completed step rereads the encounter silently,
     * a queue movement touching this encounter rereads it, and every device
     * change republishes the progress line. */
    private listenForUpdates(uuid: string): void {
        this.stopRefreshing?.();
        const stopQueue = this.pipeline.queue.queue$.onChange(() => this.followQueueChange(uuid));
        const stopActivity = this.pipeline.activity.subscribe(() => this.publishCurrentAnalysis());
        const stopProcessing = this.pipeline.lifecycle.onProcessingFinished(() => {
            void this.refresh(uuid, false);
        });
        this.stopRefreshing = () => {
            stopQueue();
            stopActivity();
            stopProcessing();
        };
    }

    /** The queue moved: the sheet rereads the encounter only when the movement
     * touches its own entry, never for another encounter's progress. */
    private followQueueChange(uuid: string): void {
        const queuePosition = QueuePosition.fromQueue(this.pipeline.queue.queue$.get(), uuid);
        if (this.queuePosition?.isSameAs(queuePosition)) {
            return;
        }
        this.queuePosition = queuePosition;
        void this.refresh(uuid, false);
    }

    private logLoaded(uuid: string, loaded: LoadedEncounter): void {
        const isSummaryComplete =
            loaded.summary.verdict === SummaryVerdict.Written && loaded.summary.summary.isComplete;
        let nbProsodyMeasures = 0;
        if (loaded.voice.verdict === VoiceVerdict.Measured) {
            nbProsodyMeasures = loaded.voice.prosody.measures.length;
        }
        this.logger.debug('[EncounterSheetState] loaded', {
            uuid,
            nbSpeechTurns: loaded.speechTurns.length,
            queueStatus: loaded.queue.status,
            hasSummary: loaded.summary.verdict === SummaryVerdict.Written,
            isSummaryComplete,
            nbProsodyMeasures,
        });
    }

    private publishView(loaded: LoadedEncounter): void {
        this.loadState.showReady(this.presenter.getView(loaded, this.getCurrentAnalysis(loaded), this.focusStartMs));
    }

    private publishCurrentAnalysis(): void {
        const loaded = this.loaded;
        if (loaded === null) {
            return;
        }
        this.recordQueuePosition(loaded.encounter.getUuid());
        this.loadState.showReady(this.presenter.getView(loaded, this.getCurrentAnalysis(loaded), this.focusStartMs));
    }

    /** The figures the published view was built from: a later queue change that
     * tells the same ones for this encounter needs no reread. */
    private recordQueuePosition(encounterUuid: string): void {
        this.queuePosition = QueuePosition.fromQueue(this.pipeline.queue.queue$.get(), encounterUuid);
    }

    private async refresh(uuid: string, isLoading: boolean): Promise<void> {
        if (isLoading) {
            this.loadState.showLoading();
        }

        try {
            const loaded = await this.loader.load(uuid);
            this.loaded = loaded;
            this.recordQueuePosition(uuid);
            this.publishView(loaded);
            this.logLoaded(uuid, loaded);
        } catch (error: unknown) {
            this.loaded = null;
            this.handleLoadFailure(uuid, error);
        }
    }
}

Container.register(
    EncounterSheetState,
    () =>
        new EncounterSheetState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(FailureNotifier),
            Container.get(EncounterSheetLoader),
            Container.get(SummaryRequester),
            new PipelineWatchCollection(
                Container.get(QueueState),
                Container.get(PipelineActivity),
                Container.get(PipelineLifecycle),
            ),
            Container.get(EncounterSheetPresenter),
        ),
);
