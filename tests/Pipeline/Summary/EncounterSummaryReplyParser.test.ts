import { SpeechTurn } from '@/Entity/SpeechTurn';
import { LlmJsonReplyReader } from '@/InferenceModel';
import { EncounterSummaryComposer } from '@/Pipeline/Summary/EncounterSummaryComposer';
import { EncounterSummaryReplyParser } from '@/Pipeline/Summary/EncounterSummaryReplyParser';
import { SummaryFactResolver } from '@/Pipeline/Summary/SummaryFactResolver';
import { SummaryReplyPayloadReader } from '@/Pipeline/Summary/SummaryReplyPayloadReader';
import { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';

const planOf = (): SummaryBlockPlan =>
    new SummaryBlockPlan(0, [
        new SpeechTurn('turn-a', 0, 1_200, 'je vais bien', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9),
        new SpeechTurn('turn-b', 1_200, 3_400, 'je dors mal', 'patient', 0.8),
    ]);

describe(EncounterSummaryReplyParser, () => {
    const parser = new EncounterSummaryReplyParser(
        new SummaryReplyPayloadReader(new LlmJsonReplyReader()),
        new SummaryFactResolver(),
        new EncounterSummaryComposer(),
    );

    it('resolves a cited fact against the planned turns', () => {
        const block = parser.parse(
            '{"themes":["sommeil"],"facts":["Le patient dort mal. [2]"]}',
            planOf(),
        )?.block;

        expect(block).not.toBeUndefined();
        expect(block?.themes).toEqual(['sommeil']);
        expect(block?.facts).toHaveLength(1);
        expect(block?.facts[0].text).toBe('Le patient dort mal.');
        expect(block?.facts[0].turnId).toBe('turn-b');
        expect(block?.facts[0].startTime).toBe(1_200);
        expect(block?.facts[0].endTime).toBe(3_400);
        expect(block?.facts[0].speakerLabel).toBe('patient');
    });

    it('keeps the block bounds on the produced block', () => {
        const block = parser.parse('{"themes":[],"facts":[]}', planOf())?.block;

        expect(block?.index).toBe(0);
        expect(block?.startTime).toBe(0);
        expect(block?.endTime).toBe(3_400);
    });

    it('drops a fact citing a turn outside the block', () => {
        const result = parser.parse('{"themes":[],"facts":["Le patient dort mal. [9]"]}', planOf());

        expect(result?.block.facts).toEqual([]);
        expect(result?.nbRejectedFacts).toBe(1);
    });

    it('drops a fact with no citation at all', () => {
        const result = parser.parse('{"themes":[],"facts":["Le patient dort mal."]}', planOf());

        expect(result?.block.facts).toEqual([]);
        expect(result?.nbRejectedFacts).toBe(1);
    });

    it('drops a degenerate fact', () => {
        const result = parser.parse('{"themes":[],"facts":["P [2]","Oui [1]"]}', planOf());

        expect(result?.block.facts).toEqual([]);
        expect(result?.nbRejectedFacts).toBe(2);
    });

    it('drops an example copy and keeps a prefixed real fact', () => {
        const result = parser.parse(
            '{"themes":[],"facts":["The patient sleeps badly. [2]","P: Le patient dort mal. [2]"]}',
            planOf(),
        );

        expect(result?.block.facts).toHaveLength(1);
        expect(result?.block.facts[0].text).toBe('Le patient dort mal.');
        expect(result?.nbRejectedFacts).toBe(1);
    });

    it('reads the first turn of a range or a list citation', () => {
        const block = parser.parse(
            '{"themes":[],"facts":["Le patient dort mal [1-2]","Il parle peu le soir [1, 2]"]}',
            planOf(),
        )?.block;

        expect(block?.facts.map((fact) => fact.turnId)).toEqual(['turn-a', 'turn-a']);
    });

    it('merges an answer split into two top-level objects', () => {
        const block = parser.parse(
            '{"themes":["sommeil"]}\n{"facts":["Le patient dort mal. [2]"]}',
            planOf(),
        )?.block;

        expect(block?.themes).toEqual(['sommeil']);
        expect(block?.facts).toHaveLength(1);
    });

    it('deduplicates repeated facts and themes', () => {
        const result = parser.parse(
            '{"themes":["Sommeil","sommeil"],"facts":["Le patient dort mal. [2]","le  patient  dort mal. [2]"]}',
            planOf(),
        );

        expect(result?.block.themes).toEqual(['Sommeil']);
        expect(result?.block.facts).toHaveLength(1);
    });

    it('merges two themes that carry the same words', () => {
        const block = parser.parse(
            '{"themes":["Personne","Personne et personne"],"facts":[]}',
            planOf(),
        )?.block;

        expect(block?.themes).toEqual(['Personne']);
    });

    it('keeps a theme made only of short words', () => {
        const block = parser.parse('{"themes":["Le ça"],"facts":[]}', planOf())?.block;

        expect(block?.themes).toEqual(['Le ça']);
    });

    it('returns null when no object parses', () => {
        expect(parser.parse('je ne peux pas répondre', planOf())).toBeNull();
        expect(parser.parse('{"themes": "pas un tableau"}', planOf())).toBeNull();
    });

    it('parses the merged themes of the reduce call', () => {
        expect(parser.parseThemes('{"themes":["sommeil","famille","sommeil"]}')).toEqual(['sommeil', 'famille']);
    });

    it('reads no theme from an object without the array', () => {
        expect(parser.parseThemes('{"facts":["Le patient dort mal. [2]"]}')).toEqual([]);
    });

    it('returns null for a reduce answer without a parsable object', () => {
        expect(parser.parseThemes('{"themes":"sommeil"}')).toBeNull();
        expect(parser.parseThemes('')).toBeNull();
    });
});
