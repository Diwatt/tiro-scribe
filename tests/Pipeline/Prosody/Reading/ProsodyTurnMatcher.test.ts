/**
 * ProsodyTurnMatcher tests: attributed turns are paired with their persisted
 * row by turn id, order is kept and a turn without a row is dropped.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { ProsodyTurnMatcher } from '@/Pipeline';

const turnOf = (id: string, startTime: number): SpeechTurn =>
    new SpeechTurn(id, startTime, startTime + 1_000, 'texte', 0.9, new SpeakerAttribution('patient', 1), new AsrOrigin('fr', 0));

const rowOf = (turnId: string): TurnProsodyRecord =>
    new TurnProsodyRecord({ encounterId: 'encounter-1', turnId, medianPitchHz: 200 });

describe('ProsodyTurnMatcher', () => {
    const matcher = (): ProsodyTurnMatcher => new ProsodyTurnMatcher();

    it('pairs each turn with its row in turn order', () => {
        const turns = [turnOf('turn-2', 2_000), turnOf('turn-1', 0)];
        const rows = [rowOf('turn-1'), rowOf('turn-2')];

        const matched = matcher().match(turns, rows);

        expect(matched.map((prosodyTurn) => prosodyTurn.turn.id)).toEqual(['turn-2', 'turn-1']);
        expect(matched.map((prosodyTurn) => prosodyTurn.row.getMedianPitchHz())).toEqual([200, 200]);
    });

    it('drops a turn without a persisted row', () => {
        const matched = matcher().match([turnOf('turn-1', 0), turnOf('turn-missing', 2_000)], [rowOf('turn-1')]);

        expect(matched.map((prosodyTurn) => prosodyTurn.turn.id)).toEqual(['turn-1']);
    });

    it('returns no pair without any turn or row', () => {
        expect(matcher().match([], [rowOf('turn-1')])).toEqual([]);
        expect(matcher().match([turnOf('turn-1', 0)], [])).toEqual([]);
    });
});
