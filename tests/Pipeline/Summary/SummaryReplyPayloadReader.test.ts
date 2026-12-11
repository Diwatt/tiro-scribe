import { LlmJsonReplyReader } from '@/InferenceModel';
import { SummaryReplyPayloadReader } from '@/Pipeline/Summary/SummaryReplyPayloadReader';

describe(SummaryReplyPayloadReader, () => {
    const reader = new SummaryReplyPayloadReader(new LlmJsonReplyReader());

    it('reads the themes and the facts of one object', () => {
        const payload = reader.read('{"themes":["sommeil"],"facts":["Le patient dort mal. [2]"]}');

        expect(payload?.themes).toEqual(['sommeil']);
        expect(payload?.facts).toEqual(['Le patient dort mal. [2]']);
    });

    it('merges the objects of a split answer', () => {
        const payload = reader.read('{"themes":["sommeil"]}\n{"facts":["Le patient dort mal. [2]"]}');

        expect(payload?.themes).toEqual(['sommeil']);
        expect(payload?.facts).toHaveLength(1);
    });

    it('ignores an object that breaks the contract', () => {
        const payload = reader.read('{"themes":"sommeil"} {"themes":["famille"]}');

        expect(payload?.themes).toEqual(['famille']);
        expect(payload?.facts).toEqual([]);
    });

    it('reads no payload from an answer without an object', () => {
        expect(reader.read('je ne peux pas répondre')).toBeNull();
    });
});
