jest.mock('@/Core/Container', () => ({ Container: { register: jest.fn(), get: jest.fn(() => undefined) } }));

import type { AppLogger } from '@/Core/AppLogger';
import type { AppRouter } from '@/Core/AppRouter';
import { RoutePath } from '@/Navigation';
import type { DraftLoader } from '@/ViewModel/Encounter/Note/DraftLoader';
import type { DraftPresenter } from '@/ViewModel/Encounter/Note/DraftPresenter';
import { DraftState } from '@/ViewModel/Encounter/Note/DraftState';
import type { DraftStore } from '@/ViewModel/Encounter/Note/DraftStore';
import { ScreenLoadVerdict } from '@/ViewModel/ScreenLoad/ScreenLoadVerdict';

const makeState = () => {
    const loader = { load: jest.fn().mockResolvedValue({}) };
    const appRouter = { back: jest.fn(), open: jest.fn() };
    const logger = { error: jest.fn() };
    const texts = new Map<string, string>();
    const store = {
        getText: jest.fn(async (encounterUuid: string) => texts.get(encounterUuid) ?? ''),
        setText: jest.fn(async (encounterUuid: string, text: string) => {
            texts.set(encounterUuid, text);
        }),
    };
    const presenter = {
        getView: jest.fn(() => ({ subtitle: 'Lotus', hasComparison: true })),
        getFailureMessage: () => 'failed',
    };
    const state = new DraftState(
        loader as unknown as DraftLoader,
        presenter as unknown as DraftPresenter,
        store as unknown as DraftStore,
        appRouter as unknown as AppRouter,
        logger as unknown as AppLogger,
    );

    return { state, loader, appRouter, logger, store, texts };
};

describe('DraftState', () => {
    it('shows the stored text of the encounter', async () => {
        const { state, texts } = makeState();
        texts.set('enc-1', 'First note');

        await state.load('enc-1');

        expect(state.text$.get()).toBe('First note');
        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
    });

    it('leaves the field empty on an encounter without a note', async () => {
        const { state } = makeState();

        await state.load('enc-1');

        expect(state.text$.get()).toBe('');
    });

    it('stores every change at once', async () => {
        const { state, store, texts } = makeState();
        await state.load('enc-1');

        state.setText('Changed');
        await Promise.resolve();

        expect(state.text$.get()).toBe('Changed');
        expect(store.setText).toHaveBeenCalledWith('enc-1', 'Changed');
        expect(texts.get('enc-1')).toBe('Changed');
    });

    it('keeps the typed text and reports a failed save', async () => {
        const { state, store, logger } = makeState();
        await state.load('enc-1');
        store.setText.mockRejectedValueOnce(new Error('disk full'));

        state.setText('private words');
        await Promise.resolve();
        await Promise.resolve();

        expect(state.text$.get()).toBe('private words');
        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
        expect(JSON.stringify(logger.error.mock.calls)).not.toContain('private words');
    });

    it('ignores a change before an encounter is loaded', () => {
        const { state, store } = makeState();

        state.setText('Changed');

        expect(state.text$.get()).toBe('');
        expect(store.setText).not.toHaveBeenCalled();
    });

    it('stays on screen while the same encounter regains focus', async () => {
        const { state } = makeState();
        await state.load('enc-1');

        const reload = state.load('enc-1');

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
        await reload;
    });

    it('drops the answer of an encounter left meanwhile', async () => {
        const { state, loader } = makeState();
        loader.load.mockRejectedValueOnce(new Error('late failure'));
        const first = state.load('enc-1');
        await state.load('enc-2');
        await first;

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
    });

    it('reports a failure without logging the text, then retries', async () => {
        const { state, loader, logger, texts } = makeState();
        texts.set('enc-1', 'private words');
        loader.load.mockRejectedValueOnce(new Error('boom'));

        await state.load('enc-1');

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Failed);
        expect(JSON.stringify(logger.error.mock.calls)).not.toContain('private words');

        await state.retry();

        expect(state.view$.get().verdict).toBe(ScreenLoadVerdict.Ready);
    });

    it('has nothing to retry before an encounter is loaded', async () => {
        const { state, loader } = makeState();

        await state.retry();

        expect(loader.load).not.toHaveBeenCalled();
    });

    it('opens the comparison only with a text', async () => {
        const { state, appRouter } = makeState();
        state.openComparison();
        await state.load('enc-1');
        state.setText('   ');
        state.openComparison();

        expect(appRouter.open).not.toHaveBeenCalled();

        state.setText('A note');
        state.openComparison();

        expect(appRouter.open).toHaveBeenCalledWith(RoutePath.NOTE_COMPARISON, { encounterUuid: 'enc-1' });
    });

    it('goes back', () => {
        const { state, appRouter } = makeState();

        state.goBack();

        expect(appRouter.back).toHaveBeenCalledTimes(1);
    });
});
