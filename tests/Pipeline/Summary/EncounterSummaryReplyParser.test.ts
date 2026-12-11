import { SpeechTurn } from '@/Entity/SpeechTurn';
import { LlmJsonReplyReader } from '@/InferenceModel';
import { EncounterSummaryReplyParser } from '@/Pipeline/Summary/EncounterSummaryReplyParser';
import { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';

const planOf = (): SummaryBlockPlan =>
    new SummaryBlockPlan(0, [
        new SpeechTurn('turn-a', 0, 1_200, 'je vais bien', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9),
        new SpeechTurn('turn-b', 1_200, 3_400, 'je dors mal', 'patient', 0.8),
    ]);

describe(EncounterSummaryReplyParser, () => {
    const parser = new EncounterSummaryReplyParser(new LlmJsonReplyReader());

    it('resolves a cited fact against the planned turns', () => {
        const block = parser.parse('{"themes":["sommeil"],"facts":["Le patient dort mal [2]"]}', planOf());

        expect(block).not.toBeNull();
        expect(block?.themes).toEqual(['sommeil']);
        expect(block?.facts).toHaveLength(1);
        expect(block?.facts[0].text).toBe('Le patient dort mal');
        expect(block?.facts[0].turnId).toBe('turn-b');
        expect(block?.facts[0].startTime).toBe(1_200);
        expect(block?.facts[0].endTime).toBe(3_400);
        expect(block?.facts[0].speakerLabel).toBe('patient');
    });

    it('keeps the block bounds on the produced block', () => {
        const block = parser.parse('{"themes":[],"facts":[]}', planOf());

        expect(block?.index).toBe(0);
        expect(block?.startTime).toBe(0);
        expect(block?.endTime).toBe(3_400);
    });

    it('drops a fact citing a turn outside the block', () => {
        const block = parser.parse('{"themes":[],"facts":["inventée [9]"]}', planOf());

        expect(block?.facts).toEqual([]);
    });

    it('drops a fact with no citation at all', () => {
        const block = parser.parse('{"themes":[],"facts":["sans source"]}', planOf());

        expect(block?.facts).toEqual([]);
    });

    it('reads the first turn of a range or a list citation', () => {
        const block = parser.parse(
            '{"themes":[],"facts":["Dort mal [1-2]","Parle peu [1, 2]"]}',
            planOf(),
        );

        expect(block?.facts.map((fact) => fact.turnId)).toEqual(['turn-a', 'turn-a']);
    });

    it('merges an answer split into two top-level objects', () => {
        const raw = '{"themes":["sommeil"]}\n{"facts":["Le patient dort mal [2]"]}';
        const block = parser.parse(raw, planOf());

        expect(block?.themes).toEqual(['sommeil']);
        expect(block?.facts).toHaveLength(1);
    });

    it('deduplicates repeated facts and themes', () => {
        const raw = '{"themes":["Sommeil","sommeil"],"facts":["Dort mal [2]","dort mal [2]"]}';
        const block = parser.parse(raw, planOf());

        expect(block?.themes).toEqual(['Sommeil']);
        expect(block?.facts).toHaveLength(1);
    });

    it('returns null when no object parses', () => {
        expect(parser.parse('je ne peux pas répondre', planOf())).toBeNull();
        expect(parser.parse('{"themes": "pas un tableau"}', planOf())).toBeNull();
    });

    it('parses the merged themes of the reduce call', () => {
        expect(parser.parseThemes('{"themes":["sommeil","famille","sommeil"]}')).toEqual(['sommeil', 'famille']);
    });

    it('reads no theme from an object without the array', () => {
        expect(parser.parseThemes('{"facts":["Dort mal [2]"]}')).toEqual([]);
    });

    it('returns null for a reduce answer without a parsable object', () => {
        expect(parser.parseThemes('{"themes":"sommeil"}')).toBeNull();
        expect(parser.parseThemes('')).toBeNull();
    });
});
