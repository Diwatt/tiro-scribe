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
import { LoadedVoiceIdentification } from '@/ViewModel/Voice/Identification/Value/LoadedVoiceIdentification';
import { VoiceIdentificationPresenter } from '@/ViewModel/Voice/Identification/VoiceIdentificationPresenter';

dayjs.extend(utc);

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const patientFormatter = new PatientFormatter(localization, headingFormatter);
const presenter = new VoiceIdentificationPresenter(localization, headingFormatter, patientFormatter);

const ENCOUNTER = new Encounter({
    therapistId: 'therapist-1',
    uuid: 'enc-1',
    patientId: 'patient-provisional',
    createdAt: dayjs.utc('2026-11-04T10:30:00Z'),
    totalDuration: 1_800_000,
});

const loadedOf = (options: { isProvisional?: boolean; closest?: LoadedVoiceIdentification['closest'] } = {}) =>
    new LoadedVoiceIdentification(
        ENCOUNTER,
        'patient-provisional',
        new NumberedPatient('patient-provisional', 2),
        options.isProvisional ?? true,
        ['First paragraph.', 'Second paragraph.'],
        [],
        options.closest === undefined ? new NamedPatient('patient-confirmed', 'The wolf man') : options.closest,
    );

describe('VoiceIdentificationPresenter', () => {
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
        const loaded = new LoadedVoiceIdentification(ENCOUNTER, 'patient-provisional', null, true, [], [], null);

        const view = presenter.getView(loaded);

        expect(view.pseudonym).toBe(localization.getLL().encounterScreen.defaultPatientName());
    });

    it('returns the translated failure messages', () => {
        expect(presenter.getFailureMessage()).toBe(localization.getLL().voiceIdentification.loadFailed());
        expect(presenter.getAssociationFailureMessage()).toBe(
            localization.getLL().voiceIdentification.associateFailed(),
        );
        expect(presenter.getConfirmationFailureMessage()).toBe(
            localization.getLL().voiceIdentification.confirmFailed(),
        );
        expect(presenter.getSaveFailureMessage()).toBe(localization.getLL().voiceIdentification.saveFailed());
    });
});
