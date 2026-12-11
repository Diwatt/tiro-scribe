import { LlmJsonReplyReader } from '@/InferenceModel';

describe(LlmJsonReplyReader, () => {
    const reader = new LlmJsonReplyReader();

    it('reads one object', () => {
        expect(reader.readObjects('{"themes":["a"]}')).toEqual([{ themes: ['a'] }]);
    });

    it('ignores the prose and the fence around the object', () => {
        const raw = 'Voici le JSON :\n```json\n{"themes":["a"]}\n```\nVoilà.';

        expect(reader.readObjects(raw)).toEqual([{ themes: ['a'] }]);
    });

    it('reads an answer split into two top-level objects', () => {
        const raw = '{"themes":["a"]}\n{"facts":["x [2]"]}';

        expect(reader.readObjects(raw)).toEqual([{ themes: ['a'] }, { facts: ['x [2]'] }]);
    });

    it('keeps a brace inside a quoted sentence inside the object', () => {
        expect(reader.readObjects('{"themes":["a } b"]}')).toEqual([{ themes: ['a } b'] }]);
    });

    it('skips a brace that never opens an object', () => {
        expect(reader.readObjects('pas de json { ici')).toEqual([]);
    });

    it('reads nothing from an answer without an object', () => {
        expect(reader.readObjects('je ne peux pas répondre')).toEqual([]);
    });
});
