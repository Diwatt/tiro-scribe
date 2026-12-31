import type { AppConfig } from '@/Core/AppConfig';
import { Localization } from '@/Localization';
import { ComparisonPresenter } from '@/ViewModel/Encounter/Note/ComparisonPresenter';
import type { DraftPresenter } from '@/ViewModel/Encounter/Note/DraftPresenter';
import { ComparisonKind } from '@/ViewModel/Encounter/Note/Value/ComparisonKind';
import { ComparisonResult } from '@/ViewModel/Encounter/Note/Value/ComparisonResult';
import { ComparisonResultView } from '@/ViewModel/Encounter/Note/Value/ComparisonResultView';
import type { LoadedDraft } from '@/ViewModel/Encounter/Note/Value/LoadedDraft';
import { MatchedNote } from '@/ViewModel/Encounter/Note/Value/MatchedNote';
import { SaidPassage } from '@/ViewModel/Encounter/Note/Value/SaidPassage';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

const localization = new Localization();
const LL = localization.getLL();
const draftPresenter = {
    getSubtitle: () => 'Lotus',
    getFailureMessage: () => 'failed',
} as unknown as DraftPresenter;
const presenter = new ComparisonPresenter(
    localization,
    draftPresenter,
    new SampleContent({ isDev: true } as unknown as AppConfig),
);
const LOADED = {} as LoadedDraft;

describe('ComparisonPresenter', () => {
    it('words each status with its own card', () => {
        expect(presenter.getWaitingView(LOADED).kind).toBe(ComparisonKind.Waiting);
        expect(presenter.getWaitingView(LOADED).title).toBe(LL.noteComparison.waitingTitle());
        expect(presenter.getRunningView(LOADED).kind).toBe(ComparisonKind.Running);
        expect(presenter.getRunningView(LOADED).title).toBe(LL.noteComparison.runningTitle());
        expect(presenter.getFailedView(LOADED).kind).toBe(ComparisonKind.Failed);
        expect(presenter.getFailedView(LOADED).actionLabel).toBe(LL.shell.retry());
        expect(presenter.getFailureMessage()).toBe('failed');
    });

    it('says both sides agree when nothing differs', () => {
        const view = presenter.getResultView(LOADED, new ComparisonResult([], [], []), new Set());

        expect(view.kind).toBe(ComparisonKind.Identical);
    });

    it('gives each difference its quote, its time and its added state', () => {
        const result = new ComparisonResult(
            [new SaidPassage('Topic', 'One sentence', 61_000), new SaidPassage('Topic', 'Another', 62_000)],
            ['My idea'],
            [new MatchedNote('My line', 'Same words', 5_000)],
        );

        const view = presenter.getResultView(LOADED, result, new Set([61_000])) as ComparisonResultView;

        expect(view.saidOnly.map((passage) => passage.timecode)).toEqual(['01:01', '01:02']);
        expect(view.saidOnly.map((passage) => passage.isAdded)).toEqual([true, false]);
        expect(view.saidOnly[0]?.quote).toBe(LL.subjectSearch.quote({ text: 'One sentence' }));
        expect(view.notedOnly).toEqual(['My idea']);
        expect(view.matched[0]?.detail).toBe(`00:05 · ${LL.subjectSearch.quote({ text: 'Same words' })}`);
        expect(view.isSample).toBe(true);
    });

    it('marks no view as a sample in a release build', () => {
        const release = new ComparisonPresenter(
            localization,
            draftPresenter,
            new SampleContent({ isDev: false } as unknown as AppConfig),
        );

        expect(release.getWaitingView(LOADED).isSample).toBe(false);
        expect(release.getRunningView(LOADED).isSample).toBe(false);
        expect(release.getFailedView(LOADED).isSample).toBe(false);
        expect(release.getResultView(LOADED, new ComparisonResult([], [], []), new Set()).isSample).toBe(false);
        expect(
            release.getResultView(
                LOADED,
                new ComparisonResult([new SaidPassage('Topic', 'One sentence', 61_000)], [], []),
                new Set(),
            ).isSample,
        ).toBe(false);
    });
});
