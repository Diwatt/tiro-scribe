import { observable } from '@legendapp/state';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranscriptSearchHit } from '@/Retrieval';
import { SampleContent } from '../../Preview/SampleContent';
import { AnswerSample } from './AnswerSample';
import { StagePresenter } from './StagePresenter';
import { Basis } from './Value/Basis';
import { BasisKind } from './Value/BasisKind';
import { BasisSource } from './Value/BasisSource';
import type { StageView } from './Value/StageView';

/**
 * StageState - the on-demand synthesis next to the search: it names its
 * basis, runs only when asked, and stops at once on cancel or on a new search.
 */
export class StageState {
    public static readonly MAX_PASSAGES = 4;
    public static readonly MAX_SUMMARIES = 5;

    private readonly stage$ = observable<{ current: StageView | null }>({ current: null });
    private basis: Basis | null = null;
    private encounters: readonly Encounter[] = [];
    private timer: ReturnType<typeof setTimeout> | null = null;

    public constructor(
        private readonly presenter: StagePresenter,
        private readonly sample: AnswerSample,
        private readonly sampleContent: SampleContent,
    ) {}

    /** Back to the offer, without any error message. */
    public cancel(): void {
        this.stopTimer();
        if (this.basis !== null) {
            this.publish(this.presenter.getLaunchView(this.basis));
        }
    }

    public clear(): void {
        this.stopTimer();
        this.basis = null;
        this.publish(null);
    }

    public getView(): StageView | null {
        return this.stage$.current.get() as StageView | null;
    }

    /** TODO(data): the two timers stand for the engine (see AnswerSample). */
    public launch(): void {
        const basis = this.basis;
        if (basis === null) {
            return;
        }
        this.stopTimer();
        this.publish(this.presenter.getPreparingView(basis));
        this.timer = setTimeout(() => {
            this.publish(this.presenter.getWritingView(basis));
            this.timer = setTimeout(() => {
                this.timer = null;
                this.publish(this.presenter.getAnswerView(basis, this.sample.write(basis)));
            }, AnswerSample.WRITING_MS);
        }, AnswerSample.PREPARING_MS);
    }

    /** Offers to start from the closest passages of a search, else from the latest summaries. */
    public offer(encounters: readonly Encounter[], query = '', hits: readonly TranscriptSearchHit[] = []): void {
        this.clear();
        this.encounters = encounters;
        if (!this.sampleContent.isShown() || encounters.length < 2) {
            return;
        }
        this.basis = hits.length === 0 ? this.getSummaryBasis() : this.getPassageBasis(query, hits);
        this.publish(this.presenter.getLaunchView(this.basis));
    }

    /** Leaves the passages of the search for the latest summaries. */
    public useSummaries(): void {
        if (this.basis === null) {
            return;
        }
        this.stopTimer();
        this.basis = this.getSummaryBasis();
        this.publish(this.presenter.getLaunchView(this.basis));
    }

    private getPassageBasis(query: string, hits: readonly TranscriptSearchHit[]): Basis {
        const encountersById = new Map(this.encounters.map((encounter) => [encounter.getUuid(), encounter] as const));
        const sources: BasisSource[] = [];
        for (const hit of hits.slice(0, StageState.MAX_PASSAGES)) {
            const encounter = encountersById.get(hit.encounterId);
            if (encounter !== undefined) {
                sources.push(new BasisSource(hit.encounterId, encounter.getCreatedAt(), hit.startMs));
            }
        }

        return new Basis(BasisKind.Passages, query, sources);
    }

    private getSummaryBasis(): Basis {
        const newestFirst = [...this.encounters].sort(
            (first, second) => second.getCreatedAt().valueOf() - first.getCreatedAt().valueOf(),
        );

        return new Basis(
            BasisKind.Summaries,
            '',
            newestFirst
                .slice(0, StageState.MAX_SUMMARIES)
                .map((encounter) => new BasisSource(encounter.getUuid(), encounter.getCreatedAt(), null)),
        );
    }

    private publish(view: StageView | null): void {
        this.stage$.set({ current: view });
    }

    private stopTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
}

Container.register(
    StageState,
    () =>
        new StageState(
            Container.get(StagePresenter),
            Container.get(AnswerSample),
            Container.get(SampleContent),
        ),
);
