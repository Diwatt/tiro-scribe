import type { Observable, ObservableComputed } from '@legendapp/state';
import { computed, observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { Routes } from '@/Navigation';
import { type Clock, PipelineLifecycle, SystemClock } from '@/Pipeline';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';
import { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';
import type { EncounterPreview } from '@/ViewModel/Encounter/List/Value/EncounterPreview';
import { ModelInstallState } from '@/ViewModel/Models/ModelInstallState';
import { QueueState } from '@/ViewModel/Queue/QueueState';
import { HomePresenter } from './HomePresenter';
import { HomeSubjectCardLoader } from './HomeSubjectCardLoader';
import type { HomeScreenView } from './Value/HomeScreenView';
import { HomeViewReadings } from './Value/HomeViewReadings';
import type { LoadedHomeSubjectCard } from './Value/LoadedHomeSubjectCard';

/**
 * HomeState - the home screen: its navigation, the two feed lists and the one
 * view the screen renders, assembled from the live queue, device and model
 * installation readings.
 */
export class HomeState {
    /** How many encounters the home's recent list carries. */
    public static readonly RECENT_ENCOUNTER_MAX = 5;

    public readonly recentEncounters$: Observable<EncounterPreview[]> = observable([]);
    public readonly subjectCard$: Observable<LoadedHomeSubjectCard | null> = observable<LoadedHomeSubjectCard | null>(
        null,
    );
    public readonly view$: ObservableComputed<HomeScreenView>;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly clock: Clock,
        private readonly deviceMonitor: DeviceMonitor,
        private readonly modelInstall: ModelInstallState,
        private readonly queueState: QueueState,
        private readonly previewLoader: EncounterPreviewLoader,
        private readonly subjectCardLoader: HomeSubjectCardLoader,
        pipelineLifecycle: PipelineLifecycle,
        private readonly presenter: HomePresenter,
    ) {
        this.view$ = computed(() => this.presenter.getView(this.getReadings()));
        pipelineLifecycle.onProcessingFinished(() => {
            void this.refreshFeed();
        });
        void this.refreshFeed();
    }

    /** Checks the model installation once; the panel and the record hero follow it. */
    public async ensureSetupComplete(): Promise<void> {
        await this.modelInstall.ensureSetupComplete();
    }

    /** Opens the full encounters list, including the encounters without an attributed subject. */
    public openAllEncounters(): void {
        this.appRouter.open(Routes.ENCOUNTERS);
    }

    /** The home only lists readable encounters: every row opens the fiche directly. */
    public openEncounter(encounterUuid: string): void {
        this.appRouter.open(Routes.ENCOUNTER, { encounterUuid });
    }

    /** Opens the voice identification screen on this encounter. */
    public openIdentification(encounterUuid: string): void {
        this.appRouter.open(Routes.IDENTIFICATION, { encounterUuid });
    }

    /** Opens the models page from the download panel. */
    public openModels(): void {
        this.appRouter.open(Routes.MODELS);
    }

    /** Opens the pre-encounter sheet once every required model is installed. */
    public openPreEncounter(): void {
        if (this.modelInstall.isRecordingBlocked()) {
            return;
        }
        this.appRouter.open(Routes.PRE_ENCOUNTER);
    }

    /** Opens the transcription queue from the home tiles. */
    public openQueue(): void {
        this.appRouter.open(Routes.QUEUE);
    }

    /** Rereads both feed lists: called at construction, on every focus and after a processing pass. */
    public async refreshFeed(): Promise<void> {
        await Promise.all([this.reloadRecentEncounters(), this.reloadSubjectCard()]);
    }

    private getReadings(): HomeViewReadings {
        return new HomeViewReadings(
            this.clock.now(),
            this.recentEncounters$.get(),
            this.subjectCard$.get(),
            this.queueState.queue$.get(),
            this.deviceMonitor.isCharging.get(),
            this.deviceMonitor.availableDiskBytes.get(),
            this.modelInstall.getInstallSummary(),
        );
    }

    private async reloadRecentEncounters(): Promise<void> {
        try {
            const sources = await this.previewLoader.loadRecent(HomeState.RECENT_ENCOUNTER_MAX);
            this.recentEncounters$.set(this.presenter.getPreviews(sources));
        } catch (error: unknown) {
            this.logger.error('[HomeState] recent encounters failed', { message: ErrorMessage.describe(error) });
        }
    }

    private async reloadSubjectCard(): Promise<void> {
        try {
            this.subjectCard$.set(await this.subjectCardLoader.load());
        } catch (error: unknown) {
            this.logger.error('[HomeState] subject card failed', { message: ErrorMessage.describe(error) });
        }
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
            Container.get(QueueState),
            Container.get(EncounterPreviewLoader),
            Container.get(HomeSubjectCardLoader),
            Container.get(PipelineLifecycle),
            Container.get(HomePresenter),
        ),
);
