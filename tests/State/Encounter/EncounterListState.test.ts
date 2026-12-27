jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import type { AppLogger } from '@/Core/AppLogger';
import { EncounterPreview } from '@/ViewData';
import { EncounterListState } from '@/State/Encounter/EncounterListState';
import type { EncounterPreviewLoader } from '@/State/Encounter/EncounterPreviewLoader';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const PREVIEWS = [
    new EncounterPreview('enc-new', 'Subject 2', 'Today', 'Words.'),
    new EncounterPreview('enc-none', 'Subject', 'Yesterday', ''),
];

const makeState = (loadAll: jest.Mock = jest.fn().mockResolvedValue(PREVIEWS)) => {
    const logger = makeLogger();
    const state = new EncounterListState({ loadAll } as unknown as EncounterPreviewLoader, logger);

    return { state, logger, loadAll };
};

describe('EncounterListState.load', () => {
    it('stores every encounter preview the loader returns', async () => {
        const { state } = makeState();

        await state.load();

        expect(state.previews$.get()).toBe(PREVIEWS);
    });

    it('logs a failed load and keeps the previous list', async () => {
        const loadAll = jest.fn().mockResolvedValueOnce(PREVIEWS).mockRejectedValueOnce(new Error('locked'));
        const { state, logger } = makeState(loadAll);
        await state.load();

        await state.load();

        expect(state.previews$.get()).toBe(PREVIEWS);
        expect(logger.error).toHaveBeenCalledWith('[EncounterListState] load failed', { message: 'locked' });
    });
});
