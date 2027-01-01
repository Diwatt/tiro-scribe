import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import type { ModelConfigResolver } from '@/InferenceModel';
import { Localization } from '@/Localization';
import { ActivityPhase, type PipelineActivity, PipelineActivityReading } from '@/Pipeline';
import type { SearchResult } from '@/Retrieval';
import type { SampleContent } from '@/ViewModel/Preview/SampleContent';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import type { AnswerWriter } from '@/ViewModel/PatientSearch/Synthesis/AnswerWriter';
import { SynthesisPresenter } from '@/ViewModel/PatientSearch/Synthesis/SynthesisPresenter';
import { SynthesisState } from '@/ViewModel/PatientSearch/Synthesis/SynthesisState';
import type { SummarySourceLoader } from '@/ViewModel/PatientSearch/Synthesis/SummarySourceLoader';
import { AnswerSentence } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerSentence';
import type { AnswerView } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerView';
import type { LaunchView } from '@/ViewModel/PatientSearch/Synthesis/Value/LaunchView';
import { ObstacleKind } from '@/ViewModel/PatientSearch/Synthesis/Value/ObstacleKind';
import { SummarySource } from '@/ViewModel/PatientSearch/Synthesis/Value/SummarySource';
import { SynthesisPhase } from '@/ViewModel/PatientSearch/Value/SynthesisPhase';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const ENCOUNTERS = [1, 2, 3, 4, 5, 6].map(
    (month) =>
        new Encounter({
            therapistId: 'therapist-1',
            uuid: `enc-${month}`,
            createdAt: dayjs.utc(`2026-0${month}-10T10:00:00Z`),
        }),
);
const SUMMARY_OF = (encounterId: string): SummarySource =>
    new SummarySource(encounterId, dayjs.utc('2026-01-10T10:00:00Z'), `résumé ${encounterId}`);
const hit = (encounterId: string, text = `texte ${encounterId}`): SearchResult =>
    ({ provenance: { encounterId, startMs: 134_000 }, text }) as unknown as SearchResult;

interface StateOptions {
    isShown?: boolean;
    summaries?: readonly SummarySource[];
    load?: jest.Mock;
    write?: jest.Mock;
    isModelInstalled?: boolean;
    getPhase?: () => ActivityPhase;
}

const makeState = (options: StateOptions = {}) => {
    const summarySourceLoader = {
        load: options.load ?? jest.fn(async () => options.summaries ?? []),
    };
    const write =
        options.write ??
        jest.fn(async (_texts, _languageTag, _signal, onWriting: () => void) => {
            onWriting();

            return [new AnswerSentence('Phrase une', 1)];
        });
    const modelConfigResolver = { isInstalled: jest.fn(async () => options.isModelInstalled ?? true) };
    const pipelineActivity = {
        getReading: jest.fn(
            () => new PipelineActivityReading((options.getPhase ?? (() => ActivityPhase.Idle))(), null, null, null, null, 0),
        ),
    };
    const state = new SynthesisState(
        new SynthesisPresenter(localization, new DateFormatter(localization)),
        { isShown: () => options.isShown ?? true } as SampleContent,
        summarySourceLoader as unknown as SummarySourceLoader,
        { write } as unknown as AnswerWriter,
        modelConfigResolver as unknown as ModelConfigResolver,
        pipelineActivity as unknown as PipelineActivity,
    );

    return { state, write, summarySourceLoader };
};

const kindOf = (state: SynthesisState): SynthesisPhase | null => state.getView()?.kind ?? null;

describe('SynthesisState', () => {
    it('offers to start from the summaries that hold one, newest first', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6'), SUMMARY_OF('enc-4')] });

        await state.offer(ENCOUNTERS);

        expect((state.getView() as LaunchView).basisLabel).toBe(LL.synthesis.basisSummaryMany({ count: 2 }));
    });

    it('offers the closest passages of known encounters after a search', async () => {
        const { state, write } = makeState({ summaries: [SUMMARY_OF('enc-6')] });

        await state.offer(ENCOUNTERS, 'travail', [
            hit('enc-1', 'p1'),
            hit('unknown', 'px'),
            hit('enc-2', 'p2'),
            hit('enc-3', 'p3'),
            hit('enc-4', 'p4'),
        ]);

        expect((state.getView() as LaunchView).basisLabel).toBe(LL.synthesis.basisPassageMany({ count: 3 }));

        await state.launch();

        expect(write).toHaveBeenCalledWith(['p1', 'p2', 'p3'], 'fr', expect.anything(), expect.any(Function));
    });

    it('offers nothing in a delivered app nor under two encounters', async () => {
        const delivered = makeState({ isShown: false, summaries: [SUMMARY_OF('enc-6')] });
        const single = makeState({ summaries: [SUMMARY_OF('enc-1')] });

        await delivered.state.offer(ENCOUNTERS);
        await single.state.offer(ENCOUNTERS.slice(0, 1));

        expect(delivered.state.getView()).toBeNull();
        expect(single.state.getView()).toBeNull();
    });

    it('says there is no summary to start from', async () => {
        const { state } = makeState({ summaries: [] });

        await state.offer(ENCOUNTERS);

        expect(state.getView()).toMatchObject({ obstacle: ObstacleKind.NoSummary });
    });

    it('says the synthesis model is missing instead of offering', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], isModelInstalled: false });

        await state.offer(ENCOUNTERS);

        expect(state.getView()).toMatchObject({ obstacle: ObstacleKind.ModelMissing });
    });

    it('says the analysis is running instead of offering', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], getPhase: () => ActivityPhase.Processing });

        await state.offer(ENCOUNTERS);

        expect(state.getView()).toMatchObject({ obstacle: ObstacleKind.Busy });
    });

    it('runs only when asked: prepares, writes, then answers', async () => {
        let notifyWriteCalled: () => void = () => undefined;
        let notifyWriting: () => void = () => undefined;
        let releaseWrite: () => void = () => undefined;
        const writeCalled = new Promise<void>((resolve) => {
            notifyWriteCalled = resolve;
        });
        const writingSeen = new Promise<void>((resolve) => {
            notifyWriting = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            releaseWrite = resolve;
        });
        const write = jest.fn(async (_texts, _languageTag, _signal, onWriting: () => void) => {
            notifyWriteCalled();
            await gate;
            onWriting();
            notifyWriting();

            return [new AnswerSentence('Phrase une', 1)];
        });
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], write });
        await state.offer(ENCOUNTERS);

        expect(kindOf(state)).toBe(SynthesisPhase.Launch);

        const launching = state.launch();
        await writeCalled;
        expect(state.getView()).toMatchObject({ title: LL.synthesis.preparing() });

        releaseWrite();
        await writingSeen;
        expect(state.getView()).toMatchObject({ title: LL.synthesis.writing() });

        await launching;
        expect((state.getView() as AnswerView).sentences.map((sentence) => sentence.text)).toEqual(['Phrase une']);
    });

    it('says the analysis took the device before writing anything', async () => {
        let phase = ActivityPhase.Idle;
        const { state, write } = makeState({ summaries: [SUMMARY_OF('enc-6')], getPhase: () => phase });
        await state.offer(ENCOUNTERS);
        phase = ActivityPhase.Processing;

        await state.launch();

        expect(state.getView()).toMatchObject({ obstacle: ObstacleKind.Busy });
        expect(write).not.toHaveBeenCalled();
    });

    it('goes back to the offer at once on cancel and aborts the write', async () => {
        let notifyWriteCalled: () => void = () => undefined;
        let releaseWrite: () => void = () => undefined;
        const signals: AbortSignal[] = [];
        const writeCalled = new Promise<void>((resolve) => {
            notifyWriteCalled = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            releaseWrite = resolve;
        });
        const write = jest.fn(async (_texts, _languageTag, writeSignal: AbortSignal) => {
            signals.push(writeSignal);
            notifyWriteCalled();
            await gate;

            return [];
        });
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], write });
        await state.offer(ENCOUNTERS);

        const launching = state.launch();
        await writeCalled;
        state.cancel();

        expect(kindOf(state)).toBe(SynthesisPhase.Launch);
        expect(signals[0]?.aborted).toBe(true);

        releaseWrite();
        await launching;
        expect(kindOf(state)).toBe(SynthesisPhase.Launch);
    });

    it('says the write is long past a minute and still answers', async () => {
        jest.useFakeTimers();
        let notifyWriting: () => void = () => undefined;
        let releaseAnswer: () => void = () => undefined;
        const writingSeen = new Promise<void>((resolve) => {
            notifyWriting = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            releaseAnswer = resolve;
        });
        const write = jest.fn(async (_texts, _languageTag, _signal, onWriting: () => void) => {
            onWriting();
            notifyWriting();
            await gate;

            return [new AnswerSentence('Phrase une', 1)];
        });
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], write });
        await state.offer(ENCOUNTERS);

        const launching = state.launch();
        await writingSeen;
        jest.advanceTimersByTime(SynthesisState.SLOW_AFTER_MS);

        expect(state.getView()).toMatchObject({ detail: LL.synthesis.slow() });

        releaseAnswer();
        await launching;
        expect(kindOf(state)).toBe(SynthesisPhase.Answer);
        jest.useRealTimers();
    });

    it('says the write failed, the answer replaced by its obstacle', async () => {
        const write = jest.fn(async () => {
            throw new Error('boom');
        });
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], write });
        await state.offer(ENCOUNTERS);

        await state.launch();

        expect(state.getView()).toMatchObject({ obstacle: ObstacleKind.Failed });
    });

    it('forgets everything on clear', async () => {
        const { state, write } = makeState({ summaries: [SUMMARY_OF('enc-6')] });
        await state.offer(ENCOUNTERS);

        state.clear();
        await state.launch();
        state.cancel();
        await state.preferSummaries();

        expect(state.getView()).toBeNull();
        expect(write).not.toHaveBeenCalled();
    });

    it('leaves the passages for the summaries', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')] });
        await state.offer(ENCOUNTERS, 'travail', [hit('enc-1')]);

        await state.preferSummaries();

        expect((state.getView() as LaunchView).title).toBe(LL.synthesis.recentTitle());
    });

    it('drops an offer overtaken by a newer one before it answers', async () => {
        let resolveFirst: (sources: readonly SummarySource[]) => void = () => undefined;
        const firstSources = new Promise<readonly SummarySource[]>((resolve) => {
            resolveFirst = resolve;
        });
        const load = jest
            .fn()
            .mockReturnValueOnce(firstSources)
            .mockResolvedValue([SUMMARY_OF('enc-5')]);
        const { state, write } = makeState({ load });

        const first = state.offer(ENCOUNTERS);
        await state.offer(ENCOUNTERS);
        resolveFirst([SUMMARY_OF('enc-1')]);
        await first;
        await state.launch();

        expect(write).toHaveBeenCalledWith(['résumé enc-5'], 'fr', expect.anything(), expect.any(Function));
    });

    it('offers a launch only while the offer card is on screen', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')] });
        await state.offer(ENCOUNTERS);
        expect(state.hasOffer()).toBe(true);

        await state.launch();
        expect(state.hasOffer()).toBe(false);

        state.clear();
        expect(state.hasOffer()).toBe(false);
    });

    it('has no launchable offer when the synthesis model is missing', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], isModelInstalled: false });

        await state.offer(ENCOUNTERS);

        expect(state.hasOffer()).toBe(false);
    });

    it('sends only the first words of each passage to the model', async () => {
        const longText = `${'mot '.repeat(200)}fin`;
        const { state, write } = makeState({ summaries: [SUMMARY_OF('enc-6')] });

        await state.offer(ENCOUNTERS, 'travail', [hit('enc-1', longText)]);
        await state.launch();

        const texts = write.mock.calls[0]?.[0] as readonly string[];
        expect(texts).toHaveLength(1);
        expect(texts[0]?.length).toBeLessThanOrEqual(SynthesisState.MAX_PASSAGE_CHARS);
        expect(texts[0]?.endsWith('mot')).toBe(true);
        expect(texts[0]).not.toContain('fin');
    });

    it('stops a write in flight when the screen is left and leaves the offer', async () => {
        let notifyWriteCalled: () => void = () => undefined;
        let releaseWrite: () => void = () => undefined;
        const signals: AbortSignal[] = [];
        const writeCalled = new Promise<void>((resolve) => {
            notifyWriteCalled = resolve;
        });
        const gate = new Promise<void>((resolve) => {
            releaseWrite = resolve;
        });
        const write = jest.fn(async (_texts, _languageTag, writeSignal: AbortSignal) => {
            signals.push(writeSignal);
            notifyWriteCalled();
            await gate;

            return [];
        });
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')], write });
        await state.offer(ENCOUNTERS);

        const launching = state.launch();
        await writeCalled;
        state.stopWriting();

        expect(signals[0]?.aborted).toBe(true);
        expect(kindOf(state)).toBe(SynthesisPhase.Launch);

        releaseWrite();
        await launching;
        expect(kindOf(state)).toBe(SynthesisPhase.Launch);
    });

    it('keeps a written answer when the screen is left', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')] });
        await state.offer(ENCOUNTERS);
        await state.launch();

        state.stopWriting();

        expect(kindOf(state)).toBe(SynthesisPhase.Answer);
    });

    it('leaves the offer alone when no write is in flight', async () => {
        const { state } = makeState({ summaries: [SUMMARY_OF('enc-6')] });
        await state.offer(ENCOUNTERS);

        state.stopWriting();

        expect(kindOf(state)).toBe(SynthesisPhase.Launch);
    });
});
