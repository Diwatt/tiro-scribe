import { SpeechTurn, Transcription } from '../../src/Entity/Transcription';

describe('Transcription', () => {
    it('derives the total duration from the latest speechTurn end', () => {
        const transcription = new Transcription({
            speechTurns: [
                new SpeechTurn('turn-1', 0, 800, 'first', 'unassigned', 1),
                new SpeechTurn('turn-2', 1200, 2500, 'second', 'unassigned', 1),
            ],
        });

        expect(transcription.getTotalDurationMs()).toBe(2500);
    });

    it('returns 0 without speechTurns', () => {
        expect(new Transcription().getTotalDurationMs()).toBe(0);
    });
});
