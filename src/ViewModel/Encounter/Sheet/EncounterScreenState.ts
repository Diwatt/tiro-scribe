import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { EncounterNotFoundException, ErrorMessage } from '@/Exception';
import { Routes } from '@/Navigation';
import { PipelineActivity, PipelineLifecycle, type ProsodyMeasureKind } from '@/Pipeline';
import { FailureNotice } from '@/Service/FailureNotice';
import { EncounterScreenLoader } from '@/ViewModel/Encounter/Sheet/EncounterScreenLoader';
import { EncounterSummaryRequest } from '@/ViewModel/Encounter/Sheet/EncounterSummaryRequest';
import { EncounterStanding } from '@/ViewModel/Encounter/Sheet/Value/EncounterStanding';
import { EncounterSummaryVerdict } from '@/ViewModel/Encounter/Sheet/Value/EncounterSummaryVerdict';
import { EncounterVoiceVerdict } from '@/ViewModel/Encounter/Sheet/Value/EncounterVoiceVerdict';
import type { LoadedEncounter } from '@/ViewModel/Encounter/Sheet/Value/LoadedEncounter';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import { EncounterProgressAction, type EncounterProgressLine } from '@/ViewModel/Encounter/Sheet/Value/EncounterProgressLine';
import { EncounterTab } from '@/ViewModel/Encounter/Sheet/Value/EncounterTab';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { EncounterScreenPresenter } from './EncounterScreenPresenter';
import type { EncounterScreenView } from './Value/EncounterScreenView';

/**
 * EncounterScreenState - ViewModel of the encounter fiche: it loads the
 * encounter through EncounterScreenLoader, follows the queue and the pipeline
 * activity, and publishes the view the screen renders.
 */
export class EncounterScreenState {
    public readonly view$: ObservableObject<ScreenLoad<EncounterScreenView>>;
    public readonly selectedTab$: Observable<EncounterTab> = observable(EncounterTab.Transcript);
    public readonly selectedVoiceKind$: Observable<ProsodyMeasureKind | null> = observable<ProsodyMeasureKind | null>(null);

    private readonly loadState = new ScreenLoadState<EncounterScreenView>();
    private stopRefreshing: (() => void) | null = null;
    private encounterUuid: string | null = null;
    private focusStartMs = Number.NaN;
    private loaded: LoadedEncounter | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly failureNotice: FailureNotice,
        private readonly loader: EncounterScreenLoader,
        private readonly summaryRequest: EncounterSummaryRequest,
        private readonly queueState: QueueState,
        private readonly pipelineActivity: PipelineActivity,
        private readonly pipelineLifecycle: PipelineLifecycle,
        private readonly presenter: EncounterScreenPresenter,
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
        this.appRouter.open(Routes.ENCOUNTER_EXPORT, { encounterUuid });
    }

    /** The progress line leads to the voice identification or to the analysis follow-up. */
    public openProgressLine(line: EncounterProgressLine): void {
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        if (line.action === EncounterProgressAction.OpenIdentification) {
            this.appRouter.open(Routes.IDENTIFICATION, { encounterUuid });

            return;
        }
        this.appRouter.open(Routes.ANALYSIS, { encounterUuid });
    }

    public openVoiceHistory(): void {
        const subject = this.loaded?.subject ?? null;
        const encounterUuid = this.encounterUuid;
        if (subject === null || encounterUuid === null) {
            return;
        }
        this.appRouter.open(Routes.VOICE_HISTORY, { patientUuid: subject.patientId, encounterId: encounterUuid });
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
            this.logger.error('[EncounterScreenState] summary demand failed', {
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

    private getStanding(loaded: LoadedEncounter): EncounterStanding {
        return EncounterStanding.fromLoaded(loaded, this.queueState.queue$.get(), this.pipelineActivity.getReading());
    }

    /** An encounter that no longer exists sends the therapist back with a notice;
     * any other failure goes to the global failure surface, then leaves the screen. */
    private handleLoadFailure(uuid: string, error: unknown): void {
        if (error instanceof EncounterNotFoundException) {
            this.logger.warn('[EncounterScreenState] encounter gone, leaving the screen', {
                uuid,
                message: ErrorMessage.describe(error),
            });
            this.failureNotice.notify((Ll) => Ll.encounterScreen.gone());
        } else {
            this.logger.error('[EncounterScreenState] load failed', {
                uuid,
                message: ErrorMessage.describe(error),
            });
            this.failureNotice.notify((Ll) => Ll.activity.error());
        }
        this.loadState.showFailed(this.presenter.getFailureMessage());
        this.appRouter.backOrHome();
    }

    /** While the screen is open, every completed step rereads the encounter silently
     * and every device or queue change republishes the progress line. */
    private listenForUpdates(uuid: string): void {
        this.stopRefreshing?.();
        const stopQueue = this.queueState.queue$.onChange(() => {
            void this.refresh(uuid, false);
        });
        const stopActivity = this.pipelineActivity.subscribe(() => this.publishStanding());
        const stopProcessing = this.pipelineLifecycle.onProcessingFinished(() => {
            void this.refresh(uuid, false);
        });
        this.stopRefreshing = () => {
            stopQueue();
            stopActivity();
            stopProcessing();
        };
    }

    private logLoaded(uuid: string, loaded: LoadedEncounter): void {
        const isSummaryComplete =
            loaded.summary.verdict === EncounterSummaryVerdict.Written && loaded.summary.summary.isComplete;
        let nbProsodyMeasures = 0;
        if (loaded.voice.verdict === EncounterVoiceVerdict.Measured) {
            nbProsodyMeasures = loaded.voice.prosody.measures.length;
        }
        this.logger.debug('[EncounterScreenState] loaded', {
            uuid,
            nbSpeechTurns: loaded.speechTurns.length,
            queueStatus: loaded.queue.status,
            hasSummary: loaded.summary.verdict === EncounterSummaryVerdict.Written,
            isSummaryComplete,
            nbProsodyMeasures,
        });
    }

    private publishView(loaded: LoadedEncounter): void {
        this.loadState.showReady(this.presenter.getView(loaded, this.getStanding(loaded), this.focusStartMs));
    }

    private publishStanding(): void {
        const loaded = this.loaded;
        if (loaded === null) {
            return;
        }
        this.loadState.showReady(this.presenter.getView(loaded, this.getStanding(loaded), this.focusStartMs));
    }

    private async refresh(uuid: string, isLoading: boolean): Promise<void> {
        if (isLoading) {
            this.loadState.showLoading();
        }

        try {
            const loaded = await this.loader.load(uuid);
            this.loaded = loaded;
            this.publishView(loaded);
            this.logLoaded(uuid, loaded);
        } catch (error: unknown) {
            this.loaded = null;
            this.handleLoadFailure(uuid, error);
        }
    }
}

Container.register(
    EncounterScreenState,
    () =>
        new EncounterScreenState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(FailureNotice),
            Container.get(EncounterScreenLoader),
            Container.get(EncounterSummaryRequest),
            Container.get(QueueState),
            Container.get(PipelineActivity),
            Container.get(PipelineLifecycle),
            Container.get(EncounterScreenPresenter),
        ),
);
