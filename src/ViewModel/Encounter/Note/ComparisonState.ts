import type { ObservableObject } from '@legendapp/state';
import { AppLogger } from '@/Core/AppLogger';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { ErrorMessage } from '@/Exception';
import { RoutePath } from '@/Navigation';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';
import type { ScreenLoad } from '@/ViewModel/ScreenLoad/ScreenLoad';
import { ScreenLoadState } from '@/ViewModel/ScreenLoad/ScreenLoadState';
import { ComparisonPresenter } from './ComparisonPresenter';
import { ComparisonSample } from './ComparisonSample';
import { DraftLoader } from './DraftLoader';
import { DraftStore } from './DraftStore';
import type { ComparisonResult } from './Value/ComparisonResult';
import type { ComparisonView } from './Value/ComparisonView';
import type { LoadedDraft } from './Value/LoadedDraft';

/** ComparisonState - compares the notes of one encounter with its transcript; no text is ever logged. */
export class ComparisonState {
    public readonly view$: ObservableObject<ScreenLoad<ComparisonView>>;

    private addedStartTimes: ReadonlySet<number> = new Set();
    private encounterUuid: string | null = null;
    private loaded: LoadedDraft | null = null;
    private readonly loadState = new ScreenLoadState<ComparisonView>();
    private result: ComparisonResult | null = null;
    private timer: ReturnType<typeof setTimeout> | null = null;

    public constructor(
        private readonly loader: DraftLoader,
        private readonly presenter: ComparisonPresenter,
        private readonly sample: ComparisonSample,
        private readonly store: DraftStore,
        private readonly appRouter: AppRouter,
        private readonly logger: AppLogger,
        private readonly sampleContent: SampleContent,
    ) {
        this.view$ = this.loadState.load$;
    }

    /** Adds the words of one passage at the end of the notes, once, on demand only. */
    public async addToNotes(startMs: number): Promise<void> {
        const passage = this.result?.saidOnly.find((candidate) => candidate.startMs === startMs);
        const encounterUuid = this.encounterUuid;
        if (passage === undefined || encounterUuid === null || this.addedStartTimes.has(startMs)) {
            return;
        }
        try {
            await this.store.appendLine(encounterUuid, passage.text);
        } catch (error: unknown) {
            this.logger.error('[ComparisonState] add to notes failed', {
                uuid: encounterUuid,
                message: ErrorMessage.describe(error),
            });

            return;
        }
        if (this.encounterUuid !== encounterUuid) {
            return;
        }
        this.addedStartTimes = new Set([...this.addedStartTimes, startMs]);
        this.publishResult();
    }

    public dispose(): void {
        this.stopTimer();
        this.encounterUuid = null;
        this.loaded = null;
        this.result = null;
        this.addedStartTimes = new Set();
    }

    public goBack(): void {
        this.appRouter.back();
    }

    public async load(encounterUuid: string): Promise<void> {
        this.dispose();
        if (!this.sampleContent.isShown()) {
            return;
        }
        this.encounterUuid = encounterUuid;
        this.loadState.showLoading();
        try {
            const loaded = await this.loader.load(encounterUuid);
            if (this.encounterUuid !== encounterUuid) {
                return;
            }
            this.loaded = loaded;
            this.compare(encounterUuid, loaded);
        } catch (error: unknown) {
            this.logger.error('[ComparisonState] load failed', {
                uuid: encounterUuid,
                message: ErrorMessage.describe(error),
            });
            if (this.encounterUuid === encounterUuid) {
                this.loadState.showFailed(this.presenter.getFailureMessage());
            }
        }
    }

    public openEncounterAt(startMs: number): void {
        if (this.encounterUuid !== null) {
            this.appRouter.open(RoutePath.ENCOUNTER, { encounterUuid: this.encounterUuid, focusStartMs: startMs });
        }
    }

    public async retry(): Promise<void> {
        if (this.encounterUuid !== null) {
            await this.load(this.encounterUuid);
        }
    }

    /** TODO(data): the timer stands for the engine (see ComparisonSample). */
    private compare(encounterUuid: string, loaded: LoadedDraft): void {
        if (!this.sampleContent.isShown()) {
            return;
        }
        if (!loaded.isReadable) {
            this.loadState.showReady(this.presenter.getWaitingView(loaded));

            return;
        }
        this.loadState.showReady(this.presenter.getRunningView(loaded));
        this.timer = setTimeout(() => {
            this.timer = null;
            void this.runComparison(encounterUuid, loaded);
        }, ComparisonSample.DURATION_MS);
    }

    private publishResult(): void {
        if (this.loaded !== null && this.result !== null) {
            this.loadState.showReady(this.presenter.getResultView(this.loaded, this.result, this.addedStartTimes));
        }
    }

    private async runComparison(encounterUuid: string, loaded: LoadedDraft): Promise<void> {
        try {
            const text = await this.store.getText(encounterUuid);
            if (this.encounterUuid !== encounterUuid) {
                return;
            }
            this.result = this.sample.compare(text, loaded.speechTurns);
            this.publishResult();
        } catch (error: unknown) {
            this.logger.error('[ComparisonState] comparison failed', {
                uuid: encounterUuid,
                message: ErrorMessage.describe(error),
            });
            if (this.encounterUuid === encounterUuid) {
                this.loadState.showFailed(this.presenter.getFailureMessage());
            }
        }
    }

    private stopTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
}

Container.register(
    ComparisonState,
    () =>
        new ComparisonState(
            Container.get(DraftLoader),
            Container.get(ComparisonPresenter),
            Container.get(ComparisonSample),
            Container.get(DraftStore),
            Container.get(AppRouter),
            Container.get(AppLogger),
            Container.get(SampleContent),
        ),
);
