import { MergedTurn } from '@/Pipeline';

const turnOf = (speakerLabel: string, isRetained: boolean): MergedTurn =>
    new MergedTurn(speakerLabel, 0, 1_000, [], isRetained);

describe('MergedTurn', () => {
    it('qualifies only a retained turn under its own speaker', () => {
        const patient = turnOf('patient', true);
        const therapist = turnOf('therapist', true);
        const excludedPatient = turnOf('patient', false);

        expect(patient.isRetainedPatient()).toBe(true);
        expect(patient.isRetainedTherapist()).toBe(false);
        expect(therapist.isRetainedTherapist()).toBe(true);
        expect(therapist.isRetainedPatient()).toBe(false);
        expect(excludedPatient.isRetainedPatient()).toBe(false);
        expect(excludedPatient.isRetainedTherapist()).toBe(false);
    });
});
