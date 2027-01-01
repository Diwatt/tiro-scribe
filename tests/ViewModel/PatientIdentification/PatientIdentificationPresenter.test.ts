jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, NamedPatient, NumberedPatient } from '@/Entity';
import { Localization } from '@/Localization';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { LoadedPatientIdentification } from '@/ViewModel/PatientIdentification/Value/LoadedPatientIdentification';
import { PatientIdentificationPresenter } from '@/ViewModel/PatientIdentification/PatientIdentificationPresenter';

dayjs.extend(utc);

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new PatientIdentificationPresenter(localization, headingFormatter, patientFormatter);

const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    patientId: 'patient-provisional',
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
    totalDuration: 1_800_000,
});

const loadedOf = (options: { isProvisional?: boolean; closest?: LoadedPatientIdentification['closest'] } = {}) =>
    new LoadedPatientIdentification(
        ENCOUNTER,
        'patient-provisional',
        new NumberedPatient('patient-provisional', 2),
        options.isProvisional ?? true,
        ['First paragraph.', 'Second paragraph.'],
        [],
        options.closest === undefined ? new NamedPatient('patient-confirmed', 'The wolf man') : options.closest,
    );

describe('PatientIdentificationPresenter', () => {
    it('builds the session recap, the pseudonym and the closest subject', () => {
        const view = presenter.getView(loadedOf());

        expect(view.encounterTitle).toBe(headingFormatter.getTitle(ENCOUNTER.getCreatedAt()));
        expect(view.durationLabel).toBe(headingFormatter.getDuration(1_800_000));
        expect(view.summaryParagraphs).toEqual(['First paragraph.', 'Second paragraph.']);
        expect(view.pseudonym).toBe(patientFormatter.getPseudonym(2));
        expect(view.closestPatientName).toBe('The wolf man');
        expect(view.isProvisional).toBe(true);
    });

    it('leaves the closest subject empty when none is suggested', () => {
        const view = presenter.getView(loadedOf({ closest: null }));

        expect(view.closestPatientName).toBeNull();
    });

    it('falls back to the generic subject label without a subject identity', () => {
        const loaded = new LoadedPatientIdentification(ENCOUNTER, 'patient-provisional', null, true, [], [], null);

        const view = presenter.getView(loaded);

        expect(view.pseudonym).toBe(localization.getLL().encounterScreen.defaultPatientName());
    });

    it('returns the translated failure messages', () => {
        expect(presenter.getFailureMessage()).toBe(localization.getLL().patientIdentification.loadFailed());
        expect(presenter.getAssociationFailureMessage()).toBe(
            localization.getLL().patientIdentification.associateFailed(),
        );
        expect(presenter.getConfirmationFailureMessage()).toBe(
            localization.getLL().patientIdentification.confirmFailed(),
        );
        expect(presenter.getSaveFailureMessage()).toBe(localization.getLL().patientIdentification.saveFailed());
    });
});
