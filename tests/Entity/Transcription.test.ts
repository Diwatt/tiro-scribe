import { SpeechTurn } from '../../src/Entity/SpeechTurn';
import { AsrOrigin } from '../../src/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '../../src/Entity/Value/SpeakerAttribution';
import { Transcription } from '../../src/Entity/Transcription';

describe('Transcription', () => {
    describe('model file checksum trace', () => {
        it('defaults to an empty string', () => {
            expect(new Transcription({ encounterId: 'encounter-1' }).getModelFileChecksum()).toBe('');
        });

        it('carries the bundle checksum through the constructor and the setter', () => {
            const transcription = new Transcription({ encounterId: 'encounter-1', modelFileChecksum: 'checksum-1' });
            expect(transcription.getModelFileChecksum()).toBe('checksum-1');

            transcription.setModelFileChecksum('checksum-2');
            expect(transcription.getModelFileChecksum()).toBe('checksum-2');
        });
    });

    it('derives the total duration from the latest speechTurn end', () => {
        const transcription = new Transcription({ encounterId: 'encounter-1',
            speechTurns: [
                new SpeechTurn('turn-1', 0, 800, 'first', 1, new SpeakerAttribution('unassigned')),
                new SpeechTurn('turn-2', 1200, 2500, 'second', 1, new SpeakerAttribution('unassigned')),
            ],
        });

        expect(transcription.getTotalDurationMs()).toBe(2500);
    });

    it('returns 0 without speechTurns', () => {
        expect(new Transcription({ encounterId: 'encounter-1' }).getTotalDurationMs()).toBe(0);
    });

    describe('getOpeningWords', () => {
        it('returns the text of the first speech turn', () => {
            const transcription = new Transcription({
                encounterId: 'encounter-1',
                speechTurns: [
                    new SpeechTurn('turn-1', 0, 800, 'first words', 1, new SpeakerAttribution('unassigned')),
                    new SpeechTurn('turn-2', 1200, 2500, 'second', 1, new SpeakerAttribution('unassigned')),
                ],
            });

            expect(transcription.getOpeningWords()).toBe('first words');
        });

        it('returns an empty string without speech turns', () => {
            expect(new Transcription({ encounterId: 'encounter-1' }).getOpeningWords()).toBe('');
        });
    });

    describe('replaceSegmentTurns', () => {
        it('replaces the turns of a segment without duplicating them on replay', () => {
            const transcription = new Transcription({ encounterId: 'encounter-1', speechTurns: [] });
            transcription.replaceSegmentTurns(0, [new SpeechTurn('a', 0, 500, 'one', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))]);
            transcription.replaceSegmentTurns(0, [new SpeechTurn('b', 0, 500, 'replayed', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))]);

            const turns = transcription.getSpeechTurns();
            expect(turns).toHaveLength(1);
            expect(turns[0].id).toBe('b');
            expect(turns[0].segmentIndex).toBe(0);
        });

        it('keeps the turns of other segments', () => {
            const transcription = new Transcription({ encounterId: 'encounter-1', speechTurns: [] });
            transcription.replaceSegmentTurns(0, [new SpeechTurn('a', 0, 500, 'one', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))]);
            transcription.replaceSegmentTurns(1, [new SpeechTurn('b', 500, 900, 'two', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 1))]);
            transcription.replaceSegmentTurns(0, [new SpeechTurn('c', 0, 500, 'one again', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))]);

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
            const transcription = new Transcription({ encounterId: 'encounter-1', speechTurns: [legacy] });
            transcription.replaceSegmentTurns(0, [new SpeechTurn('a', 0, 500, 'one', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))]);
            transcription.replaceSegmentTurns(1, [new SpeechTurn('b', 1200, 1500, 'two', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 1))]);

            const turns = transcription.getSpeechTurns();
            expect(turns.map((turn) => turn.id)).toEqual(['a', 'legacy', 'b']);
        });
    });

    describe('speaker attribution', () => {
        const attributedTranscription = (): Transcription => {
            const transcription = new Transcription({ encounterId: 'encounter-1',
                speechTurns: [
                    new SpeechTurn('turn-1', 0, 800, 'first', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0)),
                    new SpeechTurn('turn-2', 1200, 2500, 'second', 0.8, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 1)),
                ],
            });
            transcription.applySpeakerAttribution([
                SpeechTurn.withAttribution(transcription.getSpeechTurns()[0], 'therapist', 1, null),
                SpeechTurn.withAttribution(transcription.getSpeechTurns()[1], 'patient', 0.5, null),
            ]);

            return transcription;
        };

        it('withAttribution moves only the speaker fields', () => {
            const source = new SpeechTurn('turn-1', 0, 800, 'first', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 3));
            const attributed = SpeechTurn.withAttribution(source, 'therapist', 0.7, null);

            expect(attributed.id).toBe('turn-1');
            expect(attributed.startTime).toBe(0);
            expect(attributed.endTime).toBe(800);
            expect(attributed.text).toBe('first');
            expect(attributed.confidence).toBe(0.9);
            expect(attributed.languageTag).toBe('fr');
            expect(attributed.segmentIndex).toBe(3);
            expect(attributed.speakerLabel).toBe('therapist');
            expect(attributed.speakerConfidence).toBe(0.7);
        });

        it('withoutAttribution brings the turn back to its pre-diarization state', () => {
            const source = new SpeechTurn('turn-1', 0, 800, 'first', 0.9, new SpeakerAttribution('therapist', 0.7), new AsrOrigin('fr', 0));
            const reset = SpeechTurn.withoutAttribution(source);

            expect(reset.speakerLabel).toBe(SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL);
            expect(reset.speakerConfidence).toBeNull();
            expect(reset.text).toBe('first');
        });

        it('applySpeakerAttribution moves the speaker fields of every stored turn', () => {
            const transcription = attributedTranscription();
            const turns = transcription.getSpeechTurns();

            expect(turns.map((turn) => turn.speakerLabel)).toEqual(['therapist', 'patient']);
            expect(turns.map((turn) => turn.speakerConfidence)).toEqual([1, 0.5]);
            expect(turns.map((turn) => turn.text)).toEqual(['first', 'second']);
            expect(turns.map((turn) => [turn.startTime, turn.endTime])).toEqual([
                [0, 800],
                [1200, 2500],
            ]);
            expect(turns.map((turn) => turn.segmentIndex)).toEqual([0, 1]);
        });

        it('applySpeakerAttribution rejects a count mismatch and a turn order mix-up', () => {
            const transcription = new Transcription({ encounterId: 'encounter-1',
                speechTurns: [new SpeechTurn('turn-1', 0, 800, 'first', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))],
            });

            expect(() => transcription.applySpeakerAttribution([])).toThrow('carries 0 turns for 1 stored turns');
            expect(() =>
                transcription.applySpeakerAttribution([
                    new SpeechTurn('other-id', 0, 800, 'first', 0.9, new SpeakerAttribution('therapist', 1), new AsrOrigin('fr', 0)),
                ]),
            ).toThrow('mismatches the stored turn turn-1');
        });

        it('resetSpeakerAttribution unattributes every turn and keeps the text', () => {
            const transcription = attributedTranscription();
            transcription.resetSpeakerAttribution();

            const turns = transcription.getSpeechTurns();
            expect(turns.map((turn) => turn.speakerLabel)).toEqual([
                SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
                SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL,
            ]);
            expect(turns.map((turn) => turn.speakerConfidence)).toEqual([null, null]);
            expect(turns.map((turn) => turn.text)).toEqual(['first', 'second']);
        });

        it('re-reads plain JSON turns and moves their speaker fields through the statics', () => {
            const stored = new Transcription({
                encounterId: '',
                modelName: '',
                modelVersion: '',
                speechTurns: JSON.parse(
                    JSON.stringify([
                        new SpeechTurn('turn-1', 0, 800, 'first', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0)),
                        new SpeechTurn('turn-2', 1200, 2500, 'second', 0.4, new SpeakerAttribution('unattributed', 0.85), new AsrOrigin('fr', 1)),
                    ]),
                ),
            });

            stored.applySpeakerAttribution([
                SpeechTurn.withAttribution(stored.getSpeechTurns()[0], 'therapist', 1, null),
                SpeechTurn.withAttribution(stored.getSpeechTurns()[1], 'patient', 0.5, null),
            ]);

            const turns = stored.getSpeechTurns();
            expect(turns.map((turn) => turn.speakerLabel)).toEqual(['therapist', 'patient']);
            expect(turns.map((turn) => turn.confidence)).toEqual([0.9, 0.4]);
            stored.resetSpeakerAttribution();
            const resetTurns = stored.getSpeechTurns();
            expect(resetTurns.map((turn) => turn.speakerConfidence)).toEqual([null, null]);
            expect(resetTurns.map((turn) => turn.text)).toEqual(['first', 'second']);
        });

        it('hasSpeakerAttribution follows the attribution state', () => {
            const unattributed = new Transcription({ encounterId: 'encounter-1',
                speechTurns: [new SpeechTurn('turn-1', 0, 800, 'first', 0.9, SpeakerAttribution.UNATTRIBUTED, new AsrOrigin('fr', 0))],
            });
            expect(unattributed.hasSpeakerAttribution()).toBe(false);

            expect(attributedTranscription().hasSpeakerAttribution()).toBe(true);
        });
    });
});
