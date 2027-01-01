import { observable } from '@legendapp/state';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { LlmRunner, ModelConfigResolver } from '@/InferenceModel';
import { ActivityPhase, PipelineActivity } from '@/Pipeline';
import type { SearchResult } from '@/Retrieval';
import { SampleContent } from '../../Preview/SampleContent';
import { SynthesisPhase } from '../Value/SynthesisPhase';
import { AnswerWriter } from './AnswerWriter';
import { SummarySourceLoader } from './SummarySourceLoader';
import { SynthesisPresenter } from './SynthesisPresenter';
import { Basis } from './Value/Basis';
import { BasisKind } from './Value/BasisKind';
import { BasisSource } from './Value/BasisSource';
import { ObstacleKind } from './Value/ObstacleKind';
import type { SynthesisView } from './Value/SynthesisView';

/**
 * SynthesisState - the on-demand synthesis next to the search: it names its
 * basis, writes only when asked on the device model, says why it cannot, and
 * stops at once on cancel or on a new search.
 */
export class SynthesisState {
    /** The passages of a search the offer reads, at most. */
    public static readonly MAX_PASSAGES = 4;
    /** The longest wording kept from one passage: the prefill stays short. */
    public static readonly MAX_PASSAGE_CHARS = 320;
    /** The newest summaries the offer reads, at most. */
    public static readonly MAX_SUMMARIES = 5;
    /** Past this wait, the synthesis still running says it is long. */
    public static readonly SLOW_AFTER_MS = 60_000;

    private readonly synthesis$ = observable<{ current: SynthesisView | null }>({ current: null });
    private abortController: AbortController | null = null;
    private basis: Basis | null = null;
    private basisTexts: readonly string[] = [];
    private encounters: readonly Encounter[] = [];
    private isWriting = false;
    private launchNumber = 0;
    private offerNumber = 0;
    private slowTimer: ReturnType<typeof setTimeout> | null = null;

    public constructor(
        private readonly presenter: SynthesisPresenter,
        private readonly sampleContent: SampleContent,
        private readonly summarySourceLoader: SummarySourceLoader,
        private readonly answerWriter: AnswerWriter,
        private readonly modelConfigResolver: ModelConfigResolver,
        private readonly pipelineActivity: PipelineActivity,
    ) {}

    /** Back to the offer, without any error message. */
    public cancel(): void {
        this.stopLaunch();
        if (this.basis !== null) {
            this.publish(this.presenter.getLaunchView(this.basis));
        }
    }

    public clear(): void {
        this.stopLaunch();
        this.offerNumber += 1;
        this.basis = null;
        this.basisTexts = [];
        this.publish(null);
    }

    public getView(): SynthesisView | null {
        return this.synthesis$.current.get() as SynthesisView | null;
    }

    /** True while the offer is on screen: a launch would write now. */
    public hasOffer(): boolean {
        const view = this.getView();

        return this.basis !== null && view !== null && view.kind === SynthesisPhase.Launch;
    }

    /** Writes the answer from the offered sources: the model first, then the
     * sentences; a long write says so, an obstacle replaces the answer. */
    public async launch(): Promise<void> {
        const basis = this.basis;
        if (basis === null || this.basisTexts.length === 0) {
            return;
        }
        this.stopLaunch();
        const launchNumber = this.launchNumber;
        this.isWriting = true;
        try {
            await this.write(basis, launchNumber);
        } finally {
            if (launchNumber === this.launchNumber) {
                this.isWriting = false;
            }
        }
    }

    /** Offers to start from the closest passages of a search, else from the newest summaries. */
    public async offer(encounters: readonly Encounter[], query = '', hits: readonly SearchResult[] = []): Promise<void> {
        this.clear();
        this.encounters = encounters;
        if (!this.sampleContent.isShown() || encounters.length < 2) {
            return;
        }
        const offerNumber = this.offerNumber;
        if (hits.length > 0) {
            this.offerPassages(query, hits);
        } else {
            await this.offerSummaries(offerNumber);
        }
        await this.publishOffer(offerNumber);
    }

    /** Leaves the passages of a search for the newest summaries. */
    public async preferSummaries(): Promise<void> {
        if (this.basis === null) {
            return;
        }
        this.stopLaunch();
        this.offerNumber += 1;
        const offerNumber = this.offerNumber;
        await this.offerSummaries(offerNumber);
        await this.publishOffer(offerNumber);
    }

    /** Stops a write in flight when its screen is left; a written answer stays. */
    public stopWriting(): void {
        if (this.isWriting) {
            this.cancel();
        }
    }

    private getLanguageTag(): string | null {
        const [encounter] = this.encounters;

        return encounter?.getLanguageTag() ?? null;
    }

    /** The one reason the synthesis cannot start now, if any. */
    private async getObstacle(): Promise<ObstacleKind | null> {
        if (this.pipelineActivity.getReading().phase !== ActivityPhase.Idle) {
            return ObstacleKind.Busy;
        }

        return (await this.modelConfigResolver.isInstalled(LlmRunner.CAPABILITY)) ? null : ObstacleKind.ModelMissing;
    }

    private offerPassages(query: string, hits: readonly SearchResult[]): void {
        const encountersById = new Map(this.encounters.map((encounter) => [encounter.getUuid(), encounter] as const));
        const sources: BasisSource[] = [];
        const texts: string[] = [];
        for (const hit of hits.slice(0, SynthesisState.MAX_PASSAGES)) {
            const encounter = encountersById.get(hit.provenance.encounterId);
            if (encounter === undefined) {
                continue;
            }
            sources.push(new BasisSource(hit.provenance.encounterId, encounter.getCreatedAt(), hit.provenance.startMs));
            texts.push(SynthesisState.shortenPassage(hit.text));
        }
        this.basis = new Basis(BasisKind.Passages, query, sources);
        this.basisTexts = texts;
    }

    /** The newest encounters that hold a summary; without any, the offer says so. */
    private async offerSummaries(offerNumber: number): Promise<void> {
        const summarySources = await this.summarySourceLoader.load(this.encounters, SynthesisState.MAX_SUMMARIES);
        if (offerNumber !== this.offerNumber) {
            return;
        }
        if (summarySources.length === 0) {
            this.basis = null;
            this.basisTexts = [];
            this.publish(this.presenter.getUnavailableView(ObstacleKind.NoSummary));

            return;
        }
        this.basis = new Basis(
            BasisKind.Summaries,
            '',
            summarySources.map((source) => new BasisSource(source.encounterId, source.createdAt, null)),
        );
        this.basisTexts = summarySources.map((source) => source.text);
    }

    private publish(view: SynthesisView | null): void {
        this.synthesis$.set({ current: view });
    }

    private async publishOffer(offerNumber: number): Promise<void> {
        const obstacle = await this.getObstacle();
        const basis = this.basis;
        if (offerNumber !== this.offerNumber || basis === null) {
            return;
        }
        if (obstacle !== null) {
            this.publish(this.presenter.getUnavailableView(obstacle));

            return;
        }
        this.publish(this.presenter.getLaunchView(basis));
    }

    private startSlowTimer(launchNumber: number): void {
        this.slowTimer = setTimeout(() => {
            if (launchNumber === this.launchNumber) {
                this.publish(this.presenter.getSlowView());
            }
        }, SynthesisState.SLOW_AFTER_MS);
    }

    private stopLaunch(): void {
        this.launchNumber += 1;
        this.isWriting = false;
        this.abortController?.abort();
        this.abortController = null;
        this.stopSlowTimer();
    }

    private stopSlowTimer(): void {
        if (this.slowTimer !== null) {
            clearTimeout(this.slowTimer);
            this.slowTimer = null;
        }
    }

    /** The first words of one passage, cut between words: Gemma reads less before writing. */
    private static shortenPassage(text: string): string {
        const trimmed = text.trim();
        if (trimmed.length <= SynthesisState.MAX_PASSAGE_CHARS) {
            return trimmed;
        }
        const cut = trimmed.slice(0, SynthesisState.MAX_PASSAGE_CHARS);
        const lastSpace = cut.lastIndexOf(' ');

        return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trim();
    }

    private async write(basis: Basis, launchNumber: number): Promise<void> {
        const obstacle = await this.getObstacle();
        if (launchNumber !== this.launchNumber) {
            return;
        }
        if (obstacle !== null) {
            this.publish(this.presenter.getUnavailableView(obstacle));

            return;
        }
        const controller = new AbortController();
        this.abortController = controller;
        this.publish(this.presenter.getPreparingView(basis));
        this.startSlowTimer(launchNumber);
        try {
            const sentences = await this.answerWriter.write(
                this.basisTexts,
                this.getLanguageTag(),
                controller.signal,
                () => {
                    if (launchNumber === this.launchNumber) {
                        this.publish(this.presenter.getWritingView(basis));
                    }
                },
            );
            if (launchNumber !== this.launchNumber) {
                return;
            }
            this.publish(this.presenter.getAnswerView(basis, sentences));
        } catch {
            if (launchNumber === this.launchNumber) {
                this.publish(this.presenter.getUnavailableView(ObstacleKind.Failed));
            }
        } finally {
            if (launchNumber === this.launchNumber) {
                this.stopSlowTimer();
            }
        }
    }
}

Container.register(
    SynthesisState,
    () =>
        new SynthesisState(
            Container.get(SynthesisPresenter),
            Container.get(SampleContent),
            Container.get(SummarySourceLoader),
            Container.get(AnswerWriter),
            Container.get(ModelConfigResolver),
            Container.get(PipelineActivity),
        ),
);
