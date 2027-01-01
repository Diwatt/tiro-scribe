import { PatientSheetView } from '@/ViewModel/Patient/Sheet/Value/PatientSheetView';
import { LastEncounterView } from '@/ViewModel/Patient/Sheet/Value/LastEncounterView';
import { PatientIdentityView } from '@/ViewModel/PatientIdentity/Value/PatientIdentityView';

const viewOf = (
    nbEncounters: number,
    lastEncounterId: string | null,
    memorableLabel: string | null = null,
): PatientSheetView =>
    new PatientSheetView(
        new PatientIdentityView('patient-a', 'Subject 1', 'S', 'recognised once'),
        nbEncounters,
        [],
        new LastEncounterView(lastEncounterId, '3 days ago', 'Today', ''),
        [],
        memorableLabel,
    );

describe('PatientSheetView', () => {
    it('offers to name an unnamed patient that has a last encounter', () => {
        expect(viewOf(2, 'enc-1').canName()).toBe(true);
    });

    it('hides the naming action once the patient has a memorable label', () => {
        expect(viewOf(2, 'enc-1', 'The Wolf Man').canName()).toBe(false);
    });

    it('hides the naming action without a last encounter', () => {
        expect(viewOf(0, null).canName()).toBe(false);
    });

    it('reports encounters once the patient counts at least one', () => {
        expect(viewOf(1, 'enc-1').hasEncounters()).toBe(true);
    });

    it('reports no encounter for a patient with none', () => {
        expect(viewOf(0, null).hasEncounters()).toBe(false);
    });

    it('reports a last encounter once it exists', () => {
        expect(viewOf(1, 'enc-1').hasLastEncounter()).toBe(true);
    });

    it('reports no last encounter for a patient with none', () => {
        expect(viewOf(0, null).hasLastEncounter()).toBe(false);
    });
});
