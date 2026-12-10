import { LlmException } from '@/Exception';
import { SpeakerArbitrationReason, SpeakerArbitrationReply } from '@/Pipeline';

const turnIdsByIndex = new Map([
    [1, 'turn-1'],
    [2, 'turn-2'],
]);

const parse = (answer: string): SpeakerArbitrationReply => SpeakerArbitrationReply.parse(answer, turnIdsByIndex);

describe(SpeakerArbitrationReply, () => {
    it('maps a short index back to the real turn id', () => {
        const reply = parse('{"decisions":[{"turnId":1,"speaker":"therapist","reason":"dialogue_coherence"}]}');

        expect(reply.decisions).toHaveLength(1);
        expect(reply.decisions[0].turnId).toBe('turn-1');
        expect(reply.decisions[0].speakerLabel).toBe('therapist');
        expect(reply.decisions[0].reason).toBe(SpeakerArbitrationReason.DialogueCoherence);
    });

    it('defaults a missing reason to acoustic uncertainty', () => {
        const reply = parse('{"decisions":[{"turnId":2,"speaker":"patient"}]}');

        expect(reply.decisions[0].reason).toBe(SpeakerArbitrationReason.AcousticUncertainty);
    });

    it('strips a Markdown code block and parses the JSON inside', () => {
        const reply = parse('```json\n{"decisions":[{"turnId":2,"speaker":"patient"}]}\n```');

        expect(reply.decisions[0].turnId).toBe('turn-2');
    });

    it('strips a code block that closes on the result line', () => {
        const reply = parse('```json\n{"decisions":[]}```');

        expect(reply.decisions).toEqual([]);
    });

    it('strips a code block with a bare marker', () => {
        const reply = parse('```\n{"decisions":[]}\n```');

        expect(reply.decisions).toEqual([]);
    });

    it('accepts an empty decision list', () => {
        expect(parse('{"decisions":[]}').decisions).toEqual([]);
    });

    it('rejects free text around the JSON', () => {
        expect(() => parse('Here is the answer: {"decisions":[]}')).toThrow(LlmException);
    });

    it('rejects invalid JSON', () => {
        expect(() => parse('{"decisions":[')).toThrow(LlmException);
    });

    it('rejects any attempt to rewrite the text', () => {
        expect(() =>
            parse('{"decisions":[{"turnId":1,"speaker":"patient","reason":"dialogue_coherence","text":"other"}]}'),
        ).toThrow(LlmException);
    });

    it('rejects an index outside the request', () => {
        expect(() => parse('{"decisions":[{"turnId":9,"speaker":"patient"}]}')).toThrow(LlmException);
    });

    it('rejects a turn id sent as a string', () => {
        expect(() => parse('{"decisions":[{"turnId":"1","speaker":"patient"}]}')).toThrow(LlmException);
    });

    it('rejects an unknown speaker', () => {
        expect(() => parse('{"decisions":[{"turnId":1,"speaker":"arbiter"}]}')).toThrow(LlmException);
    });

    it('rejects an unknown reason', () => {
        expect(() => parse('{"decisions":[{"turnId":1,"speaker":"patient","reason":"guess"}]}')).toThrow(LlmException);
    });
});
