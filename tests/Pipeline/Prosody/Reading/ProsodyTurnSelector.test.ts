/**
 * ProsodyTurnSelector tests: only named voices with a speaker confidence at or
 * above the floor and a positive duration are retained; null confidence,
 * unattributed labels and doubtful turns are excluded and counted.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { AsrOrigin } from '@/Entity/Value/AsrOrigin';
import { SpeakerAttribution } from '@/Entity/Value/SpeakerAttribution';
import { ProsodyMeasurePolicy, ProsodyTurnRoute, ProsodyTurnSelector } from '@/Pipeline';

const turnOf = (
    id: string,
    speakerLabel: string,
    speakerConfidence: number | null,
    startTime = 0,
    endTime = 1_000,
): SpeechTurn => new SpeechTurn(id, startTime, endTime, 'texte', 0.9, new SpeakerAttribution(speakerLabel, speakerConfidence), new AsrOrigin('fr', 0));

describe('ProsodyTurnSelector', () => {
    const selector = (): ProsodyTurnSelector => new ProsodyTurnSelector(ProsodyMeasurePolicy.default());

    it('retains reliable patient and therapist turns in reading order', () => {
        const turns = [
            turnOf('therapist-1', 'therapist', 0.9, 2_000, 3_000),
            turnOf('patient-1', 'patient', 1, 0, 1_000),
        ];

        const selection = selector().select(turns);

        expect(selection.retainedTurns.map((turn) => turn.id)).toEqual(['patient-1', 'therapist-1']);
        expect(selection.nbExcludedTurns).toBe(0);
    });

    it('excludes a turn below the speaker confidence floor', () => {
        const selection = selector().select([turnOf('doubtful', 'patient', 0.89), turnOf('reliable', 'patient', 0.9)]);

        expect(selection.retainedTurns.map((turn) => turn.id)).toEqual(['reliable']);
        expect(selection.nbExcludedTurns).toBe(1);
    });

    it('excludes a turn without any attribution confidence', () => {
        const selection = selector().select([turnOf('unmeasured', 'patient', null)]);

        expect(selection.retainedTurns).toEqual([]);
        expect(selection.nbExcludedTurns).toBe(1);
    });

    it('excludes an unattributed turn', () => {
        const selection = selector().select([turnOf('raw', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 1)]);

        expect(selection.retainedTurns).toEqual([]);
        expect(selection.nbExcludedTurns).toBe(1);
    });

    it('excludes a zero-duration turn', () => {
        const selection = selector().select([turnOf('empty', 'patient', 1, 500, 500)]);

        expect(selection.retainedTurns).toEqual([]);
        expect(selection.nbExcludedTurns).toBe(1);
    });

    it('routes a retained turn to the full patient path or the intensity-only therapist path', () => {
        expect(selector().getRoute(turnOf('patient-1', 'patient', 1))).toBe(ProsodyTurnRoute.Patient);
        expect(selector().getRoute(turnOf('therapist-1', 'therapist', 1))).toBe(ProsodyTurnRoute.Therapist);
    });

    it('routes a doubtful, unattributed or zero-duration turn to the excluded path', () => {
        expect(selector().getRoute(turnOf('doubtful', 'patient', 0.89))).toBe(ProsodyTurnRoute.Excluded);
        expect(selector().getRoute(turnOf('unmeasured', 'patient', null))).toBe(ProsodyTurnRoute.Excluded);
        expect(selector().getRoute(turnOf('raw', SpeechTurn.UNATTRIBUTED_SPEAKER_LABEL, 1))).toBe(
            ProsodyTurnRoute.Excluded,
        );
        expect(selector().getRoute(turnOf('empty', 'patient', 1, 500, 500))).toBe(ProsodyTurnRoute.Excluded);
    });
});
