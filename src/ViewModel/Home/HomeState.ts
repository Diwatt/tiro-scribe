import type { Observable, ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { StepKey } from '@/Entity';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { type Clock, PipelineLifecycle, type StepCompletion, StepCompletionAnnouncer, SystemClock } from '@/Pipeline';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';
import type { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { ModelInstallState } from '@/ViewModel/ModelCatalog/ModelInstallState';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import type { QueueContent } from '@/ViewModel/Queue/Value/QueueContent';
import { FeedSourceCollection } from './Value/FeedSourceCollection';
import { HomePatientCardLoader } from './HomePatientCardLoader';
import { HomePresenter } from './HomePresenter';
import type { HomeScreenView } from './Value/HomeScreenView';
import { LoadedHome } from './Value/LoadedHome';
import type { LoadedHomePatientCard } from './Value/LoadedHomePatientCard';

/**
 * HomeState - the home screen: its navigation, the two feed lists and the single
 * view the screen renders. The feed follows the pipeline while the screen is
 * focused: a finished step, a finished pass or a readable queue change rereads it
 * once, never once per intermediate job.
 */
export class HomeState {
    /** How many encounters the home's recent list carries. */
    public static readonly RECENT_ENCOUNTER_MAX = 5;
    /** The steps whose completion changes what the home shows; their intermediate jobs never reach here. */
    public static readonly HOME_VISIBLE_STEPS: readonly StepKey[] = [
        StepKey.Asr,
        StepKey.SpeakerAttribution,
        StepKey.Prosody,
        StepKey.EncounterSummary,
    ];

    public readonly recentEncounters$: Observable<EncounterPreviewView[]> = observable([]);
    public readonly patientCard$: Observable<LoadedHomePatientCard | null> = observable<LoadedHomePatientCard | null>(
        null,
    );
    public readonly view$: ObservableComputed<HomeScreenView>;

    private queueSignature = '';
    private recentSignature = '';
    private cardSignature = '';
    private isRefreshing = false;
    private isRefreshRequested = false;
    private stopFollowing: (() => void) | null = null;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly clock: Clock,
        private readonly deviceMonitor: DeviceMonitor,
        private readonly modelInstall: ModelInstallState,
        private readonly feed: FeedSourceCollection,
        private readonly presenter: HomePresenter,
    ) {
        this.view$ = computed(() => this.presenter.getView(this.getLoadedHome()));
        this.queueSignature = HomeState.getReadableSignature(this.feed.queue.queue$.get());
        void this.refreshFeed();
    }

    /** Checks the model installation once; the panel and the record hero follow it. */
    public async ensureSetupComplete(): Promise<void> {
        await this.modelInstall.ensureSetupComplete();
    }

    /** Subscribes the feed and returns an idempotent unsubscribe; a second call replaces the first one. */
    public followPipeline(): () => void {
        this.stopFollowing?.();
        this.queueSignature = HomeState.getReadableSignature(this.feed.queue.queue$.get());
        const stopQueue = this.feed.queue.queue$.onChange(() => this.followQueueReadability());
        const stopProcessing = this.feed.lifecycle.onProcessingFinished(() => void this.refreshFeed());
        const stopStepCompletion = this.feed.stepCompletion.onStepCompleted((completion) =>
            this.followStepCompletion(completion),
        );
        let isStopped = false;
        const stop = (): void => {
            if (isStopped) {
                return;
            }
            isStopped = true;
            stopQueue();
            stopProcessing();
            stopStepCompletion();
            if (this.stopFollowing === stop) {
                this.stopFollowing = null;
            }
        };
        this.stopFollowing = stop;

        return stop;
    }

    /** Opens the full encounters list, including the encounters without an attributed subject. */
    public openAllEncounters(): void {
        this.appRouter.open(RoutePath.ENCOUNTERS);
    }

    /** The home only lists readable encounters: every row opens the encounter sheet directly. */
    public openEncounter(encounterUuid: string): void {
        this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid });
    }

    /** Opens the voice identification screen on this encounter. */
    public openIdentification(encounterUuid: string): void {
        this.appRouter.open(RoutePath.IDENTIFICATION, { encounterUuid });
    }

    /** Opens the models page from the download panel. */
    public openModels(): void {
        this.appRouter.open(RoutePath.MODELS);
    }

    /** Opens the pre-encounter sheet once every required model is installed. */
    public openPreEncounter(): void {
        if (this.modelInstall.isRecordingBlocked()) {
            return;
        }
        this.appRouter.open(RoutePath.PRE_ENCOUNTER);
    }

    /** Opens the encounters waiting for their transcription. */
    public openQueue(): void {
        this.appRouter.open(RoutePath.QUEUE);
    }

    /** Opens the analysis follow-up of the running encounter, even once its transcript is readable. */
    public openRunningEncounter(): void {
        const running = this.feed.queue.queue$.get().running;
        if (running === null) {
            return;
        }
        this.appRouter.open(RoutePath.ANALYSIS, { encounterUuid: running.encounter.getUuid() });
    }

    /** Rereads both lists; a call landing during a read runs once more after it, so no change is lost. */
    public async refreshFeed(): Promise<void> {
        if (this.isRefreshing) {
            this.isRefreshRequested = true;

            return;
        }
        this.isRefreshing = true;
        try {
            do {
                this.isRefreshRequested = false;
                await Promise.all([this.reloadRecentEncounters(), this.reloadPatientCard()]);
            } while (this.isRefreshRequested);
        } finally {
            this.isRefreshing = false;
        }
    }

    private getLoadedHome(): LoadedHome {
        return new LoadedHome(
            this.clock.now(),
            this.recentEncounters$.get(),
            this.patientCard$.get(),
            this.feed.queue.queue$.get(),
            this.deviceMonitor.isCharging$.get(),
            this.deviceMonitor.availableDiskBytes$.get(),
            this.modelInstall.getInstallSummary(),
        );
    }

    /** A step completed: the feed rereads only when the step produces
     * something the home displays. */
    private followStepCompletion(completion: StepCompletion): void {
        if (!HomeState.HOME_VISIBLE_STEPS.includes(completion.step)) {
            return;
        }
        void this.refreshFeed();
    }

    /** Rereads the feed only when a queued encounter becomes readable or leaves
     * the queue: the progress ticks keep the same signature. */
    private followQueueReadability(): void {
        const signature = HomeState.getReadableSignature(this.feed.queue.queue$.get());
        if (signature === this.queueSignature) {
            return;
        }
        this.queueSignature = signature;
        void this.refreshFeed();
    }

    /** Publishes the list only when something it shows changed: a reread that
     * brings the same rows leaves the rendered list untouched. */
    private async reloadRecentEncounters(): Promise<void> {
        try {
            const previews = this.presenter.getPreviews(
                await this.feed.previewLoader.loadRecent(HomeState.RECENT_ENCOUNTER_MAX),
            );
            const signature = HomeState.getPreviewsSignature(previews);
            if (signature === this.recentSignature) {
                return;
            }
            this.recentSignature = signature;
            this.recentEncounters$.set(previews);
        } catch (error: unknown) {
            this.logger.error('[HomeState] recent encounters failed', { message: ErrorMessage.describe(error) });
        }
    }

    /** Publishes the subject card only when its condition or its excerpt
     * changed: the card appearing is what announces a new subject to name. */
    private async reloadPatientCard(): Promise<void> {
        try {
            const card = await this.feed.patientCardLoader.load();
            const signature = HomeState.getCardSignature(card);
            if (signature === this.cardSignature) {
                return;
            }
            this.cardSignature = signature;
            this.patientCard$.set(card);
        } catch (error: unknown) {
            this.logger.error('[HomeState] subject card failed', { message: ErrorMessage.describe(error) });
        }
    }

    private static getCardSignature(card: LoadedHomePatientCard | null): string {
        if (card === null) {
            return '';
        }

        return [card.kind, card.encounter.getUuid(), card.excerpt, card.closest?.patientId ?? ''].join('|');
    }

    private static getPreviewsSignature(previews: readonly EncounterPreviewView[]): string {
        return previews
            .map((preview) =>
                [
                    preview.id,
                    preview.patientName,
                    preview.patientInitial,
                    preview.when,
                    preview.excerpt,
                    preview.badge.nbOutOfHabit,
                    preview.patientKey,
                    preview.badge.isAnalysisInProgress ? 1 : 0,
                ].join('|'),
            )
            .join('\n');
    }

    private static getReadableSignature(content: QueueContent): string {
        const entries = content.running === null ? content.waiting : [content.running, ...content.waiting];

        return entries
            .map(
                (entry) =>
                    `${entry.encounter.getUuid()}:${entry.readiness.isReadable ? 1 : 0}:${entry.readiness.isAnalysisComplete ? 1 : 0}`,
            )
            .sort()
            .join('|');
    }
}

Container.register(
    HomeState,
    () =>
        new HomeState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(SystemClock),
            Container.get(DeviceMonitor),
            Container.get(ModelInstallState),
            new FeedSourceCollection(
                Container.get(EncounterPreviewLoader),
                Container.get(HomePatientCardLoader),
                Container.get(QueueState),
                Container.get(PipelineLifecycle),
                Container.get(StepCompletionAnnouncer),
            ),
            Container.get(HomePresenter),
        ),
);
