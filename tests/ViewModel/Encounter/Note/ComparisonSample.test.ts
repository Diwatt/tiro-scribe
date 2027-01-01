import { SpeakerAttribution, SpeechTurn } from '@/Entity';
import { Localization } from '@/Localization';
import { ComparisonSample } from '@/ViewModel/Encounter/Note/ComparisonSample';

const sample = new ComparisonSample(new Localization());
const turn = (text: string, startMs: number, speaker = 'patient'): SpeechTurn =>
    new SpeechTurn(`turn-${startMs}`, startMs, startMs + 1_000, text, 1, new SpeakerAttribution(speaker));

const TURNS = [
    turn('A question asked by the therapist', 0, SpeechTurn.THERAPIST_SPEAKER_LABEL),
    turn('Too short', 1_000),
    turn('The first long sentence of the subject', 2_000),
    turn('The second long sentence of the subject', 3_000),
    turn('The third long sentence of the subject', 4_000),
    turn('The fourth long sentence of the subject', 5_000),
];

describe('ComparisonSample', () => {
    it('quotes the subject only, in the order of the encounter', () => {
        const result = sample.compare('Line one\n\n  Line two  ', TURNS);

        expect(result.matched.map((matched) => [matched.note, matched.startMs])).toEqual([['Line one', 2_000]]);
        expect(result.notedOnly).toEqual(['Line two']);
        expect(result.saidOnly.map((passage) => passage.startMs)).toEqual([3_000, 4_000]);
        expect(result.hasDifferences()).toBe(true);
    });

    it('keeps every line apart when nothing can be quoted', () => {
        const result = sample.compare('Line one', []);

        expect(result.notedOnly).toEqual(['Line one']);
        expect(result.matched).toEqual([]);
        expect(result.saidOnly).toEqual([]);
    });

    it('matches nothing without notes', () => {
        const result = sample.compare('', TURNS.slice(0, 3));

        expect(result.matched).toEqual([]);
        expect(result.hasDifferences()).toBe(false);
    });
});
