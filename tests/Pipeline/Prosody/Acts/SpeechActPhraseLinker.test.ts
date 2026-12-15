/**
 * SpeechActPhraseLinker tests: each vad phrase belongs to the act with the
 * strictly maximal overlap. Whisper jitter of a few tens of milliseconds never
 * steals the previous act's phrase, a phrase of an excluded act never leaks to
 * a retained neighbour, and a tie leaves the phrase unattached.
 */

import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { SpeechAct, SpeechActPhraseLinker } from '@/Pipeline';

const phraseOf = (startMs: number, endMs: number): SpokenPhrase =>
    SpokenPhrase.create('encounter-1', startMs, endMs, 'silero-vad@5');

const actOf = (startTime: number, endTime: number, isRetained = true): SpeechAct =>
    new SpeechAct('patient', startTime, endTime, [], isRetained);

describe('SpeechActPhraseLinker', () => {
    const linker = (): SpeechActPhraseLinker => new SpeechActPhraseLinker();

    it('keeps a phrase on the act whose overlap is strictly maximal despite whisper jitter', () => {
        const therapist = actOf(0, 3_950);
        const patient = actOf(3_950, 5_000);
        const therapistPhrase = phraseOf(0, 4_000);
        const patientPhrase = phraseOf(4_050, 5_000);

        const linked = linker().link([therapist, patient], [therapistPhrase, patientPhrase]);

        expect(linked[0].phrases.map((phrase) => phrase.getStartMs())).toEqual([0]);
        expect(linked[1].phrases.map((phrase) => phrase.getStartMs())).toEqual([4_050]);
    });

    it('never absorbs a phrase owned by an excluded act into a neighbour', () => {
        const patient = actOf(0, 1_000);
        const excluded = actOf(1_000, 2_000, false);
        const phrase = phraseOf(1_100, 1_900);

        const linked = linker().link([patient, excluded], [phrase]);

        expect(linked[0].phrases).toEqual([]);
        expect(linked[1].phrases).toHaveLength(1);
    });

    it('leaves a tied phrase unattached', () => {
        const first = actOf(0, 1_000);
        const second = actOf(1_000, 2_000);

        const linked = linker().link([first, second], [phraseOf(500, 1_500)]);

        expect(linked[0].phrases).toEqual([]);
        expect(linked[1].phrases).toEqual([]);
    });
});
