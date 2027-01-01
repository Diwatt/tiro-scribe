jest.mock('@/Core/Container', () => ({ Container: { register: jest.fn(), get: jest.fn(() => undefined) } }));

import type { EncounterNote } from '@/Entity/EncounterNote';
import type { EncounterNoteRepository } from '@/Repository/EncounterNoteRepository';
import { DraftStore } from '@/ViewModel/Encounter/Note/DraftStore';

const makeStore = (): { store: DraftStore; repository: { findByEncounter: jest.Mock; saveText: jest.Mock } } => {
    const texts = new Map<string, string>();
    const repository = {
        findByEncounter: jest.fn(async (encounterId: string) =>
            texts.has(encounterId) ? ({ getText: () => texts.get(encounterId) } as unknown as EncounterNote) : null,
        ),
        saveText: jest.fn(async (encounterId: string, text: string) => {
            if (text === '') {
                texts.delete(encounterId);

                return;
            }
            texts.set(encounterId, text);
        }),
    };
    const store = new DraftStore(repository as unknown as EncounterNoteRepository);

    return { store, repository };
};

describe('DraftStore', () => {
    it('starts empty and keeps one text per encounter', async () => {
        const { store } = makeStore();

        await store.setText('enc-1', 'First note');

        expect(await store.getText('enc-1')).toBe('First note');
        expect(await store.getText('enc-2')).toBe('');
    });

    it('writes every text through the repository', async () => {
        const { store, repository } = makeStore();

        await store.setText('enc-1', 'First note');

        expect(repository.saveText).toHaveBeenCalledWith('enc-1', 'First note');
    });

    it('appends a line without rewriting the text', async () => {
        const { store } = makeStore();
        await store.setText('enc-1', 'First note\n');

        await store.appendLine('enc-1', 'Added line');

        expect(await store.getText('enc-1')).toBe('First note\nAdded line');
    });

    it('starts the text with the line when there was none', async () => {
        const { store } = makeStore();

        await store.appendLine('enc-1', 'Added line');

        expect(await store.getText('enc-1')).toBe('Added line');
    });

    it('lets a repository failure reach the caller', async () => {
        const { store, repository } = makeStore();
        repository.saveText.mockRejectedValueOnce(new Error('disk full'));

        await expect(store.setText('enc-1', 'A note')).rejects.toThrow('disk full');
    });
});
