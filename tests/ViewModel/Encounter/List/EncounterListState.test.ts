jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import type { AppLogger } from '@/Core/AppLogger';
import { EncounterPreviewView } from '@/ViewModel/Encounter/List/Value/EncounterPreviewView';
import { EncounterListState } from '@/ViewModel/Encounter/List/EncounterListState';
import type { EncounterPreviewFormatter } from '@/ViewModel/Encounter/List/EncounterPreviewFormatter';
import type { EncounterPreviewLoader } from '@/ViewModel/Encounter/List/EncounterPreviewLoader';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const PREVIEWS = [
    new EncounterPreviewView('enc-new', 'Subject 2', '2', 'Today', 'Words.'),
    new EncounterPreviewView('enc-none', 'Subject', 'S', 'Yesterday', ''),
];

const SOURCES = [{}, {}] as unknown as Awaited<ReturnType<EncounterPreviewLoader['loadAll']>>;

const makeState = (loadAll: jest.Mock = jest.fn().mockResolvedValue(SOURCES)) => {
    const logger = makeLogger();
    const previewFormatter = { getPreviews: jest.fn(() => PREVIEWS) } as unknown as EncounterPreviewFormatter;
    const state = new EncounterListState({ loadAll } as unknown as EncounterPreviewLoader, previewFormatter, logger);

    return { state, logger, loadAll, previewFormatter };
};

describe('EncounterListState.load', () => {
    it('stores every encounter preview the loader returns', async () => {
        const { state } = makeState();

        await state.load();

        expect(state.previews$.get()).toBe(PREVIEWS);
    });

    it('logs a failed load and keeps the previous list', async () => {
        const loadAll = jest.fn().mockResolvedValueOnce(SOURCES).mockRejectedValueOnce(new Error('locked'));
        const { state, logger } = makeState(loadAll);
        await state.load();

        await state.load();

        expect(state.previews$.get()).toBe(PREVIEWS);
        expect(logger.error).toHaveBeenCalledWith('[EncounterListState] load failed', { message: 'locked' });
    });
});
