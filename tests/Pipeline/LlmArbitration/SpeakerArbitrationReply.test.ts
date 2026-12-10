import { SpeechTurn } from '@/Entity/SpeechTurn';
import { LlmException } from '@/Exception';
import {
    LlmArbitrationMotive,
    LlmArbitrationTurn,
    SpeakerArbitrationContext,
    SpeakerArbitrationReason,
    SpeakerArbitrationReply,
    TurnWordTimeline,
} from '@/Pipeline';

const turnOf = (id: string, text: string, motive: LlmArbitrationMotive | null = null): LlmArbitrationTurn =>
    new LlmArbitrationTurn(new SpeechTurn(id, 0, 1_000, text, 'patient', 0.9), motive);

const contextOf = (turns: readonly LlmArbitrationTurn[]): SpeakerArbitrationContext => {
    const turnIdsByIndex = new Map<number, string>();
    const timelinesByTurnId = new Map<string, TurnWordTimeline>();
    const mixedVoicesTurnIds = new Set<string>();
    turns.forEach((turn, index) => {
        turnIdsByIndex.set(index + 1, turn.turn.id);
        timelinesByTurnId.set(turn.turn.id, new TurnWordTimeline(turn.turn));
        if (turn.motive === LlmArbitrationMotive.MixedVoices) {
            mixedVoicesTurnIds.add(turn.turn.id);
        }
    });

    return new SpeakerArbitrationContext(turnIdsByIndex, timelinesByTurnId, mixedVoicesTurnIds);
};

const context = contextOf([
    turnOf('turn-1', 'bonjour'),
    turnOf('turn-2', 'bonjour comment allez-vous', LlmArbitrationMotive.MixedVoices),
]);

const parse = (answer: string): SpeakerArbitrationReply => SpeakerArbitrationReply.parse(answer, context);

describe(SpeakerArbitrationReply, () => {
    it('maps a short index back to the real turn id', () => {
        const reply = parse('{"decisions":[{"turnId":1,"speaker":"therapist","reason":"dialogue_coherence"}]}');

        expect(reply.decisions).toHaveLength(1);
        expect(reply.decisions[0].turnId).toBe('turn-1');
        expect(reply.decisions[0].reason).toBe(SpeakerArbitrationReason.DialogueCoherence);
    });

    it('defaults a missing reason to acoustic uncertainty', () => {
        expect(parse('{"decisions":[{"turnId":2,"speaker":"patient"}]}').decisions[0].reason).toBe(
            SpeakerArbitrationReason.AcousticUncertainty,
        );
    });

    it('parses a split inside the words of a mixed-voices turn', () => {
        const reply = parse(
            '{"splits":[{"turnId":2,"splitBeforeWord":2,"firstSpeaker":"therapist","secondSpeaker":"patient"}]}',
        );

        expect(reply.splits).toHaveLength(1);
        expect(reply.splits[0].turnId).toBe('turn-2');
        expect(reply.splits[0].splitBeforeWord).toBe(2);
    });

    it('rejects a split on a turn that is not mixed voices', () => {
        expect(() =>
            parse('{"splits":[{"turnId":1,"splitBeforeWord":1,"firstSpeaker":"therapist","secondSpeaker":"patient"}]}'),
        ).toThrow(LlmException);
    });

    it('rejects a split into the same speaker twice', () => {
        expect(() =>
            parse(
                '{"splits":[{"turnId":2,"splitBeforeWord":2,"firstSpeaker":"therapist","secondSpeaker":"therapist"}]}',
            ),
        ).toThrow(LlmException);
    });

    it('rejects a split on an edge word', () => {
        expect(() =>
            parse('{"splits":[{"turnId":2,"splitBeforeWord":0,"firstSpeaker":"therapist","secondSpeaker":"patient"}]}'),
        ).toThrow(LlmException);
        expect(() =>
            parse('{"splits":[{"turnId":2,"splitBeforeWord":4,"firstSpeaker":"therapist","secondSpeaker":"patient"}]}'),
        ).toThrow(LlmException);
    });

    it('strips a Markdown code block and parses the JSON inside', () => {
        const reply = parse('```json\n{"decisions":[{"turnId":2,"speaker":"patient"}]}\n```');

        expect(reply.decisions[0].turnId).toBe('turn-2');
    });

    it('accepts an empty answer', () => {
        expect(parse('{"decisions":[],"splits":[]}').decisions).toEqual([]);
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
