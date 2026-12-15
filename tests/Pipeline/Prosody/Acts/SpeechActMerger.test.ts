/**
 * SpeechActMerger tests: adjacent retained turns of the same speaker fold into
 * one speech act; another speaker or an excluded turn is a barrier — two
 * patient turns separated by a doubtful turn never merge into one act.
 */

import { SpeechTurn } from '@/Entity/SpeechTurn';
import { ProsodyTurnSelection, SpeechActMerger } from '@/Pipeline';

const retainedTurnOf = (id: string, startTime: number, endTime: number, speakerLabel: string): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', speakerLabel, 0.9, 'fr', 1, 0);

const excludedTurnOf = (id: string, startTime: number, endTime: number, speakerLabel: string): SpeechTurn =>
    new SpeechTurn(id, startTime, endTime, 'texte', speakerLabel, 0.9, 'fr', 0.4, 0);

describe('SpeechActMerger', () => {
    const merger = (): SpeechActMerger => new SpeechActMerger();

    it('merges consecutive retained turns carrying the same speaker label', () => {
        const turns = [
            retainedTurnOf('patient-1', 0, 1_000, 'patient'),
            retainedTurnOf('patient-2', 1_000, 2_500, 'patient'),
            retainedTurnOf('patient-3', 2_500, 4_000, 'patient'),
        ];
        const selection = new ProsodyTurnSelection(turns, 0);

        const acts = merger().merge(turns, selection);

        expect(acts).toHaveLength(1);
        expect(acts[0].startTime).toBe(0);
        expect(acts[0].endTime).toBe(4_000);
        expect(acts[0].turns.map((turn) => turn.id)).toEqual(['patient-1', 'patient-2', 'patient-3']);
    });

    it('keeps two patient turns separated by an excluded turn apart', () => {
        const first = retainedTurnOf('patient-1', 0, 1_000, 'patient');
        const doubtful = excludedTurnOf('doubtful', 1_000, 2_000, 'patient');
        const second = retainedTurnOf('patient-2', 2_000, 3_000, 'patient');
        const selection = new ProsodyTurnSelection([first, second], 1);

        const acts = merger().merge([first, doubtful, second], selection);

        expect(acts.map((act) => ({ isRetained: act.isRetained, turns: act.turns.map((turn) => turn.id) }))).toEqual([
            { isRetained: true, turns: ['patient-1'] },
            { isRetained: false, turns: ['doubtful'] },
            { isRetained: true, turns: ['patient-2'] },
        ]);
    });

    it('keeps a speaker change as a separate act', () => {
        const patient = retainedTurnOf('patient-1', 0, 1_000, 'patient');
        const therapist = retainedTurnOf('therapist-1', 1_000, 2_000, 'therapist');
        const selection = new ProsodyTurnSelection([patient, therapist], 0);

        const acts = merger().merge([patient, therapist], selection);

        expect(acts.map((act) => act.speakerLabel)).toEqual(['patient', 'therapist']);
    });
});
