import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import type { TranscriptSearchHit } from '@/Retrieval';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';
import { AnswerSample } from '@/ViewModel/PatientSearch/Synthesis/AnswerSample';
import { StagePresenter } from '@/ViewModel/PatientSearch/Synthesis/StagePresenter';
import { StageState } from '@/ViewModel/PatientSearch/Synthesis/StageState';
import type { AnswerView } from '@/ViewModel/PatientSearch/Synthesis/Value/AnswerView';
import type { LaunchView } from '@/ViewModel/PatientSearch/Synthesis/Value/LaunchView';
import { StageKind } from '@/ViewModel/PatientSearch/Synthesis/Value/StageKind';
import type { SampleContent } from '@/ViewModel/Preview/SampleContent';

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
const hit = (encounterId: string): TranscriptSearchHit =>
    ({ encounterId, startMs: 134_000 }) as unknown as TranscriptSearchHit;

const makeState = (isShown = true): StageState =>
    new StageState(
        new StagePresenter(localization, new DateFormatter(localization)),
        new AnswerSample(localization),
        { isShown: () => isShown } as SampleContent,
    );

const kindOf = (state: StageState): StageKind | null => state.getView()?.kind ?? null;

describe('StageState', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('offers the latest summaries first', () => {
        const state = makeState();
        state.offer(ENCOUNTERS);

        expect((state.getView() as LaunchView).basisLabel).toBe(
            LL.synthesis.basisSummaryMany({ count: StageState.MAX_SUMMARIES }),
        );

        state.launch();
        jest.runAllTimers();

        expect((state.getView() as AnswerView).sources.map((source) => source.encounterId)).toEqual(['enc-6', 'enc-5']);
    });

    it('offers the closest passages of known encounters after a search', () => {
        const state = makeState();
        state.offer(ENCOUNTERS, 'work', [hit('enc-1'), hit('unknown'), hit('enc-2'), hit('enc-3'), hit('enc-4')]);

        expect((state.getView() as LaunchView).basisLabel).toBe(LL.synthesis.basisPassageMany({ count: 3 }));
    });

    it('offers nothing in a delivered app nor under two encounters', () => {
        const delivered = makeState(false);
        const single = makeState();
        delivered.offer(ENCOUNTERS);
        single.offer(ENCOUNTERS.slice(0, 1));

        expect(delivered.getView()).toBeNull();
        expect(single.getView()).toBeNull();
    });

    it('runs only when asked: prepares, writes, then answers', () => {
        const state = makeState();
        state.offer(ENCOUNTERS);
        state.launch();

        expect(state.getView()).toMatchObject({ title: LL.synthesis.preparing() });

        jest.advanceTimersByTime(AnswerSample.PREPARING_MS);

        expect(state.getView()).toMatchObject({ title: LL.synthesis.writing() });

        jest.advanceTimersByTime(AnswerSample.WRITING_MS);

        expect(kindOf(state)).toBe(StageKind.Answer);
    });

    it.each([0, AnswerSample.PREPARING_MS])('goes back to the offer at once on cancel (after %d ms)', (elapsedMs) => {
        const state = makeState();
        state.offer(ENCOUNTERS);
        state.launch();
        jest.advanceTimersByTime(elapsedMs);
        state.cancel();
        jest.runAllTimers();

        expect(kindOf(state)).toBe(StageKind.Launch);
    });

    it('forgets everything on clear', () => {
        const state = makeState();
        state.offer(ENCOUNTERS);
        state.launch();
        state.clear();
        jest.runAllTimers();
        state.launch();
        state.cancel();
        state.useSummaries();

        expect(state.getView()).toBeNull();
    });

    it('leaves the passages for the summaries', () => {
        const state = makeState();
        state.offer(ENCOUNTERS, 'work', [hit('enc-1')]);
        state.useSummaries();

        expect((state.getView() as LaunchView).title).toBe(LL.synthesis.recentTitle());
    });
});
