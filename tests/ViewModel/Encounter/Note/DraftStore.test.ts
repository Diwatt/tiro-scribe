import { DraftStore } from '@/ViewModel/Encounter/Note/DraftStore';

describe('DraftStore', () => {
    it('starts empty and keeps one text per encounter', () => {
        const store = new DraftStore();
        store.setText('enc-1', 'First note');

        expect(store.getText('enc-1')).toBe('First note');
        expect(store.getText('enc-2')).toBe('');
    });

    it('appends a line without rewriting the text', () => {
        const store = new DraftStore();
        store.setText('enc-1', 'First note\n');
        store.appendLine('enc-1', 'Added line');

        expect(store.getText('enc-1')).toBe('First note\nAdded line');
    });

    it('starts the text with the line when there was none', () => {
        const store = new DraftStore();
        store.appendLine('enc-1', 'Added line');

        expect(store.getText('enc-1')).toBe('Added line');
    });

    it('never claims to be saved while the text lives in memory', () => {
        expect(new DraftStore().isPersisted()).toBe(false);
    });
});
