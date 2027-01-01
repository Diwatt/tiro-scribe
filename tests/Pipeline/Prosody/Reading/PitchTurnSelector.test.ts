/**
 * PitchTurnSelector tests: the physiological bounds reject first, then the
 * encounter median rejects the octave-error turns outside [median / 2, median * 2]
 * and the retained turns are the ones the aggregates and the pitch curve read.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import {
    PitchTurnSelector,
    ProsodyMeasurePolicy,
    ProsodyTurn,
    RejectedMeasureKind,
} from '@/Pipeline';

const prosodyTurnOf = (id: string, hz: number): ProsodyTurn =>
    new ProsodyTurn(
        new SpeechTurn(id, 0, 1_000, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0)),
        new TurnProsodyRecord({
            encounterId: 'encounter-1',
            turnId: id,
            medianPitchHz: hz,
            nbFrames: 10,
            voicedRatio: 1,
            pitchDispersionSemitones: 1,
        }),
    );

describe('PitchTurnSelector', () => {
    const selector = (): PitchTurnSelector => new PitchTurnSelector(ProsodyMeasurePolicy.default());

    it('rejects a turn outside the physiological bounds before the octave pass', () => {
        const selection = selector().select([prosodyTurnOf('high', 500), prosodyTurnOf('valid', 200)]);

        expect(selection.retainedTurns.map((turn) => turn.turn.id)).toEqual(['valid']);
        expect(selection.rejected).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pitch, value: 500 }),
        ]);
    });

    it('rejects an octave error outside [median / 2, median * 2]', () => {
        const turns = [
            prosodyTurnOf('first', 180),
            prosodyTurnOf('second', 200),
            prosodyTurnOf('third', 210),
            prosodyTurnOf('octave', 440),
        ];

        const selection = selector().select(turns);

        expect(selection.retainedTurns.map((turn) => turn.turn.id)).toEqual(['first', 'second', 'third']);
        expect(selection.rejected).toEqual([
            expect.objectContaining({ kind: RejectedMeasureKind.Pitch, value: 440 }),
        ]);
    });

    it('ignores an unmeasured pitch and returns an empty selection without any valid turn', () => {
        const selection = selector().select([prosodyTurnOf('unvoiced', 0)]);

        expect(selection.retainedTurns).toEqual([]);
        expect(selection.rejected).toEqual([]);
    });
});
