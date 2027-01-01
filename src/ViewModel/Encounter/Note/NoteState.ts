import type { Observable, ObservableObject } from '@legendapp/state';
import { observable } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { NoteLoader } from './NoteLoader';
import { NotePresenter } from './NotePresenter';
import { NoteStore } from './NoteStore';
import type { NoteView } from './Value/NoteView';

/** NoteState - the notes of one encounter: every change goes to the store at once. The text is never logged. */
export class NoteState {
    public readonly text$: Observable<string> = observable('');
    public readonly view$: ObservableObject<ScreenLoad<NoteView>>;

    private encounterUuid: string | null = null;
    private readonly loadState = new ScreenLoadState<NoteView>();

    public constructor(
        private readonly loader: NoteLoader,
        private readonly presenter: NotePresenter,
        private readonly store: NoteStore,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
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
        try {
            const loaded = await this.loader.load(encounterUuid);
            const text = await this.store.getText(encounterUuid);
            if (this.encounterUuid !== encounterUuid) {
                return;
            }
            this.text$.set(text);
            this.loadState.showReady(this.presenter.getView(loaded));
        } catch (error: unknown) {
            this.logger.error('[NoteState] load failed', {
                uuid: encounterUuid,
                message: ErrorMessage.describe(error),
            });
            if (this.encounterUuid === encounterUuid) {
                this.loadState.showFailed(this.presenter.getFailureMessage());
            }
        }
    }

    public openComparison(): void {
        if (this.encounterUuid === null || this.text$.get().trim() === '') {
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
        const encounterUuid = this.encounterUuid;
        if (encounterUuid === null) {
            return;
        }
        this.text$.set(text);
        void this.saveText(encounterUuid, text);
    }

    private async saveText(encounterUuid: string, text: string): Promise<void> {
        try {
            await this.store.setText(encounterUuid, text);
        } catch (error: unknown) {
            this.logger.error('[NoteState] save failed', {
                uuid: encounterUuid,
                message: ErrorMessage.describe(error),
            });
        }
    }
}

Container.register(
    NoteState,
    () =>
        new NoteState(
            Container.get(NoteLoader),
            Container.get(NotePresenter),
            Container.get(NoteStore),
            Container.get(AppRouter),
            Container.get(AppLogger),
        ),
);
