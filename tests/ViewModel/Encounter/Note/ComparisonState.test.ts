jest.mock('@/Core/Container', () => ({ Container: { register: jest.fn(), get: jest.fn(() => undefined) } }));

import type { AppConfig } from '@/Core/AppConfig';
import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { Localization } from '@/Localization';
import { RoutePath } from '@/Navigation';
import { ComparisonPresenter } from '@/ViewModel/Encounter/Note/ComparisonPresenter';
import { ComparisonSample } from '@/ViewModel/Encounter/Note/ComparisonSample';
import { ComparisonState } from '@/ViewModel/Encounter/Note/ComparisonState';
import type { DraftLoader } from '@/ViewModel/Encounter/Note/DraftLoader';
import type { DraftPresenter } from '@/ViewModel/Encounter/Note/DraftPresenter';
import { DraftStore } from '@/ViewModel/Encounter/Note/DraftStore';
import { ComparisonKind } from '@/ViewModel/Encounter/Note/Value/ComparisonKind';
import { ComparisonResult } from '@/ViewModel/Encounter/Note/Value/ComparisonResult';
import type { ComparisonResultView } from '@/ViewModel/Encounter/Note/Value/ComparisonResultView';
import { SaidPassage } from '@/ViewModel/Encounter/Note/Value/SaidPassage';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';
import { SampleContent } from '@/ViewModel/Preview/SampleContent';

const makeState = (isReadable = true, isDev = true) => {
    const loader = { load: jest.fn().mockResolvedValue({ isReadable, speechTurns: [] }) };
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const logger = { error: jest.fn() };
    const store = new DraftStore();
    const sampleContent = new SampleContent({ isDev } as unknown as AppConfig);
    const presenter = new ComparisonPresenter(
        new Localization(),
        {
            getSubtitle: () => 'Lotus',
            getFailureMessage: () => 'failed',
        } as unknown as DraftPresenter,
        sampleContent,
    );
    const compare = jest.fn(() => new ComparisonResult([new SaidPassage('Topic', 'One sentence', 61_000)], [], []));
    const state = new ComparisonState(
        loader as unknown as DraftLoader,
        presenter,
        { compare } as unknown as ComparisonSample,
        store,
        appRouter as unknown as AppRouter,
        logger as unknown as AppLogger,
        sampleContent,
    );

    return { state, loader, appRouter, logger, store, compare };
};

const kindOf = (state: ComparisonState): ComparisonKind | null => {
    const load = state.view$.get();

    return load.verdict === ScreenLoadVerdict.Ready ? load.view.kind : null;
};

const isAdded = (state: ComparisonState): boolean | undefined => {
    const load = state.view$.get();

    return load.verdict === ScreenLoadVerdict.Ready
        ? (load.view as ComparisonResultView).saidOnly[0]?.isAdded
        : undefined;
};

describe('ComparisonState', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('runs, then shows the differences', async () => {
        const { state, store, compare } = makeState();
        store.setText('enc-1', 'My line');
        await state.load('enc-1');

        expect(kindOf(state)).toBe(ComparisonKind.Running);

        jest.advanceTimersByTime(ComparisonSample.DURATION_MS);

        expect(compare).toHaveBeenCalledWith('My line', []);
        expect(kindOf(state)).toBe(ComparisonKind.Result);
    });

    it('waits while the transcript is not readable', async () => {
        const { state, compare } = makeState(false);
        await state.load('enc-1');
        jest.advanceTimersByTime(ComparisonSample.DURATION_MS);

        expect(kindOf(state)).toBe(ComparisonKind.Waiting);
        expect(compare).not.toHaveBeenCalled();
    });

    it('adds a passage to the notes once, on demand', async () => {
        const { state, store } = makeState();
        await state.load('enc-1');
        jest.advanceTimersByTime(ComparisonSample.DURATION_MS);

        state.addToNotes(1);
        expect(store.getText('enc-1')).toBe('');

        state.addToNotes(61_000);
        state.addToNotes(61_000);

        expect(store.getText('enc-1')).toBe('One sentence');
        expect(isAdded(state)).toBe(true);
    });

    it('stops the comparison once the screen is left', async () => {
        const { state, compare } = makeState();
        await state.load('enc-1');

        state.dispose();
        jest.advanceTimersByTime(ComparisonSample.DURATION_MS);

        expect(compare).not.toHaveBeenCalled();
    });

    it('drops an encounter loaded after the screen was left', async () => {
        const { state } = makeState();
        const load = state.load('enc-1');
        state.dispose();
        await load;

        expect(kindOf(state)).toBeNull();
    });

    it('reports a failure without logging the notes, then retries', async () => {
        const { state, loader, logger, store } = makeState();
        store.setText('enc-1', 'private words');
        loader.load.mockRejectedValueOnce(new Error('boom'));
        await state.load('enc-1');

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Failed);
        expect(JSON.stringify(logger.error.mock.calls)).not.toContain('private words');

        await state.retry();

        expect(kindOf(state)).toBe(ComparisonKind.Running);
        state.dispose();
    });

    it('keeps the new screen when an older load fails late', async () => {
        const { state, loader } = makeState();
        loader.load.mockRejectedValueOnce(new Error('late'));
        const first = state.load('enc-1');
        await state.load('enc-2');
        await first;

        expect(kindOf(state)).toBe(ComparisonKind.Running);
        state.dispose();
    });

    it('does nothing before an encounter is loaded', async () => {
        const { state, loader, appRouter } = makeState();
        await state.retry();
        state.openEncounterAt(5);

        expect(loader.load).not.toHaveBeenCalled();
        expect(appRouter.open).not.toHaveBeenCalled();
    });

    it('opens the encounter at the passage and goes back', async () => {
        const { state, appRouter } = makeState();
        await state.load('enc-1');
        state.openEncounterAt(61_000);
        state.goBack();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.ENCOUNTER, {
            encounterUuid: 'enc-1',
            focusStartMs: 61_000,
        });
        expect(appRouter.back).toHaveBeenCalledTimes(1);
        state.dispose();
    });

    it('never runs the sample engine in a release build', async () => {
        const { state, loader, compare } = makeState(true, false);
        await state.load('enc-1');
        jest.advanceTimersByTime(ComparisonSample.DURATION_MS);

        expect(loader.load).not.toHaveBeenCalled();
        expect(compare).not.toHaveBeenCalled();
        expect(kindOf(state)).toBeNull();
    });
});
