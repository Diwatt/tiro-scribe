import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import type { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import { VoiceHistoryPresenter } from './VoiceHistoryPresenter';
import type { VoiceHistoryView } from './Value/VoiceHistoryView';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { VoiceHistoryScreenLoader } from './VoiceHistoryScreenLoader';

/**
 * VoiceHistoryState - the "voice over time" screen of one patient: the
 * reference encounter (the one the screen was opened from, or the latest)
 * anchors the series and the habit band; the opened aspect is view state.
 */
export class VoiceHistoryState {
    public readonly selectedAspect$: Observable<VoiceAspect | null> = observable<VoiceAspect | null>(null);
    public readonly view$: ObservableObject<ScreenLoad<VoiceHistoryView>>;

    private readonly loadState = new ScreenLoadState<VoiceHistoryView>();
    private patientUuid: string | null = null;
    private referenceEncounterUuid: string | undefined = undefined;

    public constructor(
        private readonly logger: AppLogger,
        private readonly appRouter: AppRouter,
        private readonly loader: VoiceHistoryScreenLoader,
        private readonly presenter: VoiceHistoryPresenter,
    ) {
        this.view$ = this.loadState.load$;
    }

    public closeAspect(): void {
        this.selectedAspect$.set(null);
    }

    /** Back from an opened aspect returns to the overview first. */
    public goBack(): void {
        if (this.hasOpenAspect()) {
            this.closeAspect();

            return;
        }
        this.appRouter.back();
    }

    public hasOpenAspect(): boolean {
        return this.selectedAspect$.get() !== null;
    }

    public async load(patientUuid: string, referenceEncounterUuid?: string): Promise<void> {
        this.patientUuid = patientUuid;
        this.referenceEncounterUuid = referenceEncounterUuid;
        this.loadState.showLoading();
        try {
            const loaded = await this.loader.load(patientUuid, referenceEncounterUuid);
            const isFromEncounter = referenceEncounterUuid !== undefined;
            this.loadState.showReady(this.presenter.getView(loaded.subject, loaded.history, isFromEncounter));
        } catch (error: unknown) {
            this.publishFailure(patientUuid, error);
        }
    }

    public openAspect(aspect: VoiceAspect): void {
        this.selectedAspect$.set(aspect);
    }

    public openEncounter(encounterUuid: string): void {
        this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid });
    }

    public async retry(): Promise<void> {
        const patientUuid = this.patientUuid;
        if (patientUuid === null) {
            return;
        }
        await this.load(patientUuid, this.referenceEncounterUuid);
    }

    private publishFailure(patientUuid: string, error: unknown): void {
        this.logger.error('[VoiceHistoryState] load failed', {
            patientUuid,
            message: ErrorMessage.describe(error),
        });
        this.loadState.showFailed(this.presenter.getFailureMessage());
    }
}

Container.register(
    VoiceHistoryState,
    () =>
        new VoiceHistoryState(
            Container.get(AppLogger),
            Container.get(AppRouter),
            Container.get(VoiceHistoryScreenLoader),
            Container.get(VoiceHistoryPresenter),
        ),
);
