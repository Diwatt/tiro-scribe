import { SpeechTurn } from '@/Entity/SpeechTurn';
import { SummaryFactResolver } from '@/Pipeline/Summary/SummaryFactResolver';
import { SummaryBlockPlan } from '@/Pipeline/Summary/Value/SummaryBlockPlan';

const planOf = (): SummaryBlockPlan =>
    new SummaryBlockPlan(0, [
        new SpeechTurn('turn-a', 0, 1_200, 'je vais bien', SpeechTurn.THERAPIST_SPEAKER_LABEL, 0.9),
        new SpeechTurn('turn-b', 1_200, 3_400, 'je dors mal', 'patient', 0.8),
    ]);

describe(SummaryFactResolver, () => {
    const resolver = new SummaryFactResolver();

    it('resolves a citation into the turn it points at', () => {
        const resolved = resolver.resolve(['Le patient dort mal. [2]'], planOf());

        expect(resolved.facts).toHaveLength(1);
        expect(resolved.facts[0].turnId).toBe('turn-b');
        expect(resolved.facts[0].startTime).toBe(1_200);
        expect(resolved.facts[0].speakerLabel).toBe('patient');
        expect(resolved.nbRejectedFacts).toBe(0);
    });

    it('reads the first turn of a range or a list citation', () => {
        const resolved = resolver.resolve(
            ['Le patient dort mal. [1-2]', 'Il parle peu le soir. [1, 2]'],
            planOf(),
        );

        expect(resolved.facts.map((fact) => fact.turnId)).toEqual(['turn-a', 'turn-a']);
    });

    it('rejects a missing citation, an out-of-range turn and a degenerate fact', () => {
        const resolved = resolver.resolve(
            ['Le patient dort mal.', 'Le patient dort mal. [9]', 'P [2]'],
            planOf(),
        );

        expect(resolved.facts).toEqual([]);
        expect(resolved.nbRejectedFacts).toBe(3);
    });

    it('counts a repetition as a duplicate, not a rejection', () => {
        const resolved = resolver.resolve(
            ['Le patient dort mal. [2]', 'le  patient  dort mal. [2]'],
            planOf(),
        );

        expect(resolved.facts).toHaveLength(1);
        expect(resolved.nbRejectedFacts).toBe(0);
    });

    it('resolves nothing from an empty list', () => {
        const resolved = resolver.resolve([], planOf());

        expect(resolved.facts).toEqual([]);
        expect(resolved.nbRejectedFacts).toBe(0);
    });

    it('strips a speaker prefix before measuring and persisting the fact', () => {
        const resolved = resolver.resolve(['P: Le patient dort mal. [2]'], planOf());

        expect(resolved.facts).toHaveLength(1);
        expect(resolved.facts[0].text).toBe('Le patient dort mal.');
        expect(resolved.nbRejectedFacts).toBe(0);
    });

    it('strips a therapist prefix whatever its case and spacing', () => {
        const resolved = resolver.resolve(['t : Le patient dort mal. [1]'], planOf());

        expect(resolved.facts).toHaveLength(1);
        expect(resolved.facts[0].text).toBe('Le patient dort mal.');
    });

    it('still rejects a degenerate fact once its prefix is stripped', () => {
        const resolved = resolver.resolve(['P: Oui. [2]'], planOf());

        expect(resolved.facts).toEqual([]);
        expect(resolved.nbRejectedFacts).toBe(1);
    });

    it('rejects a fact that only repeats the prompt example', () => {
        const resolved = resolver.resolve(
            ['The patient sleeps badly. [2]', 'the patient sleeps badly [1]'],
            planOf(),
        );

        expect(resolved.facts).toEqual([]);
        expect(resolved.nbRejectedFacts).toBe(2);
    });

    it('rejects an example copy carrying a speaker prefix', () => {
        const resolved = resolver.resolve(['T: The patient sleeps badly. [2]'], planOf());

        expect(resolved.facts).toEqual([]);
        expect(resolved.nbRejectedFacts).toBe(1);
    });
});
