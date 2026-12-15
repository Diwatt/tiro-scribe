/**
 * TurnPauseFinder tests: the pauses of one speech act are the gaps between the
 * vad phrases linked to it, in stream order whatever the stored order; an
 * abutting or overlapping phrase pair is no pause.
 */

import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { SpeechAct, TurnPauseFinder } from '@/Pipeline';

const phraseOf = (startMs: number, endMs: number): SpokenPhrase =>
    SpokenPhrase.create('encounter-1', startMs, endMs, 'silero-vad@5');

const actOf = (startTime: number, endTime: number, phrases: readonly SpokenPhrase[]): SpeechAct =>
    new SpeechAct('patient', startTime, endTime, [], true, phrases);

describe('TurnPauseFinder', () => {
    const finder = (): TurnPauseFinder => new TurnPauseFinder();

    it('finds no pause when the act carries a single spoken phrase', () => {
        expect(finder().getPausesOf(actOf(0, 2_000, [phraseOf(0, 2_000)]))).toEqual([]);
    });

    it('finds one pause between two attached phrases', () => {
        const pauses = finder().getPausesOf(actOf(1_000, 6_000, [phraseOf(1_000, 2_500), phraseOf(4_000, 6_000)]));

        expect(pauses).toHaveLength(1);
        expect(pauses[0].startMs).toBe(2_500);
        expect(pauses[0].endMs).toBe(4_000);
        expect(pauses[0].getDurationMs()).toBe(1_500);
    });

    it('finds several pauses in stream order whatever the phrase order', () => {
        const pauses = finder().getPausesOf(
            actOf(0, 9_000, [phraseOf(6_000, 7_000), phraseOf(0, 1_000), phraseOf(2_500, 3_000)]),
        );

        expect(pauses.map((pause) => pause.getDurationMs())).toEqual([1_500, 3_000]);
    });

    it('treats abutting or overlapping phrases as no pause', () => {
        const pauses = finder().getPausesOf(
            actOf(0, 5_000, [phraseOf(0, 1_000), phraseOf(1_000, 2_000), phraseOf(1_800, 3_000)]),
        );

        expect(pauses).toEqual([]);
    });
});
