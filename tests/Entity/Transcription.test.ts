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

    describe('replaceSegmentTurns', () => {
        it('replaces the turns of a segment without duplicating them on replay', () => {
            const transcription = new Transcription({ speechTurns: [] });
            transcription.replaceSegmentTurns(0, [new SpeechTurn('a', 0, 500, 'one', 'unattributed', 0.9, 'fr', null, 0)]);
            transcription.replaceSegmentTurns(0, [new SpeechTurn('b', 0, 500, 'replayed', 'unattributed', 0.9, 'fr', null, 0)]);

            const turns = transcription.getSpeechTurns();
            expect(turns).toHaveLength(1);
            expect(turns[0].id).toBe('b');
            expect(turns[0].segmentIndex).toBe(0);
        });

        it('keeps the turns of other segments', () => {
            const transcription = new Transcription({ speechTurns: [] });
            transcription.replaceSegmentTurns(0, [new SpeechTurn('a', 0, 500, 'one', 'unattributed', 0.9, 'fr', null, 0)]);
            transcription.replaceSegmentTurns(1, [new SpeechTurn('b', 500, 900, 'two', 'unattributed', 0.9, 'fr', null, 1)]);
            transcription.replaceSegmentTurns(0, [new SpeechTurn('c', 0, 500, 'one again', 'unattributed', 0.9, 'fr', null, 0)]);

            const turns = transcription.getSpeechTurns();
            expect(turns.map((turn) => turn.id)).toEqual(['c', 'b']);
        });

        it('keeps legacy whole-stream turns and keeps the list time-ordered', () => {
            // A legacy row is stored without a segmentIndex key: JSON.parse yields undefined,
            // exactly what this shape mimics (the constructor default of 0 would read as segment 0).
            const legacy = {
                id: 'legacy',
                startTime: 700,
                endTime: 900,
                text: 'legacy',
                speakerLabel: 'unattributed',
                confidence: 0.9,
            } as unknown as SpeechTurn;
            const transcription = new Transcription({ speechTurns: [legacy] });
            transcription.replaceSegmentTurns(0, [new SpeechTurn('a', 0, 500, 'one', 'unattributed', 0.9, 'fr', null, 0)]);
            transcription.replaceSegmentTurns(1, [new SpeechTurn('b', 1200, 1500, 'two', 'unattributed', 0.9, 'fr', null, 1)]);

            const turns = transcription.getSpeechTurns();
            expect(turns.map((turn) => turn.id)).toEqual(['a', 'legacy', 'b']);
        });
    });
});
