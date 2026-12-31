import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { DraftLoader } from './DraftLoader';
import { DraftPresenter } from './DraftPresenter';
import { DraftStore } from './DraftStore';
import type { DraftView } from './Value/DraftView';

/** DraftState - the notes of one encounter: every change goes to the store at once. The text is never logged. */
export class DraftState {
    public readonly text$: Observable<string> = observable('');
    public readonly view$: ObservableObject<ScreenLoad<DraftView>>;

    private encounterUuid: string | null = null;
    private readonly loadState = new ScreenLoadState<DraftView>();

    public constructor(
        private readonly loader: DraftLoader,
        private readonly presenter: DraftPresenter,
        private readonly store: DraftStore,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
        private readonly sampleContent: SampleContent,
    ) {
        this.view$ = this.loadState.load$;
    }

    public goBack(): void {
        this.appRouter.back();
    }

    /** Runs each time the screen gains focus: the comparison may have added a line. */
    public async load(encounterUuid: string): Promise<void> {
        if (this.encounterUuid !== encounterUuid) {
            this.loadState.showLoading();
        }
        this.encounterUuid = encounterUuid;
        this.text$.set(this.store.getText(encounterUuid));
        try {
            const loaded = await this.loader.load(encounterUuid);
            if (this.encounterUuid === encounterUuid) {
                this.loadState.showReady(this.presenter.getView(loaded, this.store.isPersisted()));
            }
        } catch (error: unknown) {
            this.logger.error('[DraftState] load failed', {
                uuid: encounterUuid,
                message: ErrorMessage.describe(error),
            });
            if (this.encounterUuid === encounterUuid) {
                this.loadState.showFailed(this.presenter.getFailureMessage());
            }
        }
    }

    public openComparison(): void {
        if (this.encounterUuid === null || this.text$.get().trim() === '' || !this.sampleContent.isShown()) {
            return;
        }
        this.appRouter.open(RoutePath.NOTE_COMPARISON, { encounterUuid: this.encounterUuid });
    }

    public async retry(): Promise<void> {
        if (this.encounterUuid !== null) {
            await this.load(this.encounterUuid);
        }
    }

    public setText(text: string): void {
        if (this.encounterUuid === null) {
            return;
        }
        this.text$.set(text);
        this.store.setText(this.encounterUuid, text);
    }
}

Container.register(
    DraftState,
    () =>
        new DraftState(
            Container.get(DraftLoader),
            Container.get(DraftPresenter),
            Container.get(DraftStore),
            Container.get(AppRouter),
            Container.get(AppLogger),
            Container.get(SampleContent),
        ),
);
