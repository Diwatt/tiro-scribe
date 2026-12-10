import { SpeechWord } from 'on-device-speech';
import { SpeechTurn } from '@/Entity/SpeechTurn';
import { TurnWordTimeline } from '@/Pipeline';

const turnOf = (text: string): SpeechTurn => new SpeechTurn('turn-1', 0, 1_000, text, 'patient', 0.9);

const wordOf = (text: string, startMs: number, endMs: number): SpeechWord =>
    new SpeechWord(text, startMs, endMs, 1);

describe(TurnWordTimeline, () => {
    it('splits the text in reading order', () => {
        const timeline = new TurnWordTimeline(turnOf('Bonjour comment allez-vous'));

        expect(timeline.getWords()).toEqual(['Bonjour', 'comment', 'allez', 'vous']);
    });

    it('cuts proportionally without dated words, keeping every character', () => {
        const timeline = new TurnWordTimeline(turnOf('Bonjour comment allez-vous'));

        const cut = timeline.getCutOf(2);

        expect(cut?.splitAtMs).toBe(500);
        expect(cut?.firstText).toBe('Bonjour comment ');
        expect(`${cut?.firstText}${cut?.secondText}`).toBe('Bonjour comment allez-vous');
    });

    it('cuts at the dated word when the timings line up', () => {
        const timeline = new TurnWordTimeline(turnOf('Bonjour comment allez-vous'), [
            wordOf('Bonjour', 0, 200),
            wordOf('comment', 200, 400),
            wordOf('allez', 400, 700),
            wordOf('vous', 700, 1_000),
        ]);

        expect(timeline.getCutOf(2)?.splitAtMs).toBe(400);
    });

    it('falls back to the proportional cut when the timings do not line up', () => {
        const timeline = new TurnWordTimeline(turnOf('Bonjour comment allez-vous'), [wordOf('Bonjour', 0, 200)]);

        expect(timeline.getCutOf(2)?.splitAtMs).toBe(500);
    });

    it('refuses a cut on an edge word', () => {
        const timeline = new TurnWordTimeline(turnOf('Bonjour comment allez-vous'));

        expect(timeline.getCutOf(0)).toBeNull();
        expect(timeline.getCutOf(4)).toBeNull();
    });

    it('refuses a cut whose instant would land on the turn bounds', () => {
        const timeline = new TurnWordTimeline(new SpeechTurn('turn-1', 0, 1, 'un deux', 'patient', 0.9));

        expect(timeline.getCutOf(1)).toBeNull();
    });
});
