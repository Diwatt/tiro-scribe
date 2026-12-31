import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter, NamedPatient, NumberedPatient } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterHeadingFormatter } from '@/ViewModel/Wording/EncounterHeadingFormatter';
import { PatientFormatter } from '@/ViewModel/Wording/PatientFormatter';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';

dayjs.extend(utc);

const localization = new Localization();
const headingFormatter = new EncounterHeadingFormatter(localization);
const display = new PatientFormatter(localization, headingFormatter);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

const makeEncounter = (uuid: string, createdAt: string, totalDuration: number): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(createdAt), totalDuration });

const NEWEST = makeEncounter('enc-new', '2026-03-01T10:00:00Z', 3_000_000);
const OLDEST = makeEncounter('enc-old', '2026-01-01T10:00:00Z', 1_800_000);

describe('PatientFormatter', () => {
    it('reads the last encounter relative to now', () => {
        expect(display.getAgo(dayjs.utc('2026-03-01T10:00:00Z'), dayjs.utc('2026-03-04T10:00:00Z'))).toBe(
            dayjs.utc('2026-03-01T10:00:00Z').from(dayjs.utc('2026-03-04T10:00:00Z')),
        );
    });

    it('lists first encounter, rhythm, total and average durations', () => {
        const facts = display.getFacts([NEWEST, OLDEST]);

        expect(facts.map((fact) => fact.label)).toEqual([
            localized((translation) => translation.patientSheet.firstEncounter()),
            localized((translation) => translation.patientSheet.rhythm()),
            localized((translation) => translation.patientSheet.total()),
            localized((translation) => translation.patientSheet.average()),
        ]);
        expect(facts[0].value).toBe(
            OLDEST.getCreatedAt().local().format(localized((translation) => translation.patientSheet.dateFormat())),
        );
        expect(facts[1].value).toBe('Every 59 days');
        expect(facts[2].value).toBe(headingFormatter.getTotalDuration(4_800_000));
        expect(facts[3].value).toBe(headingFormatter.getDuration(2_400_000));
    });

    it('has no facts without encounters', () => {
        expect(display.getFacts([])).toEqual([]);
    });

    it('reads one encounter in the singular', () => {
        expect(display.getNbEncountersLabel(1)).toBe(localized((translation) => translation.patientList.encounterOne()));
    });

    it('reads several encounters in the plural', () => {
        expect(display.getNbEncountersLabel(4)).toBe(
            localized((translation) => translation.patientList.encounterMany({ nb: 4 })),
        );
    });

    it('has no history line without encounters', () => {
        expect(display.getHistoryLabel([], false)).toBe('');
    });

    it('reads the history of a single encounter with its month', () => {
        expect(display.getHistoryLabel([OLDEST], false)).toBe('1 encounter in January');
        expect(display.getHistoryLabel([OLDEST], true)).toBe('1 encounter in January 2026');
    });

    it('reads the history of several encounters with their rhythm', () => {
        expect(display.getHistoryLabel([NEWEST, OLDEST], false)).toBe('2 encounters since January · about every 59 days');
    });

    it('reads a daily rhythm without a number', () => {
        const nextDay = makeEncounter('enc-next', '2026-01-02T10:00:00Z', 1_800_000);

        expect(display.getHistoryLabel([nextDay, OLDEST], false)).toBe('2 encounters since January · about every day');
        expect(display.getFacts([nextDay, OLDEST])[1].value).toBe('Every day');
    });

    it('leaves the rhythm out for a single encounter', () => {
        expect(display.getFacts([OLDEST]).map((fact) => fact.label)).not.toContain(
            localized((translation) => translation.patientSheet.rhythm()),
        );
    });

    it('numbers the pseudonym with the creation rank', () => {
        expect(display.getPseudonym(3)).toBe(localized((translation) => translation.patientList.pseudonym({ number: 3 })));
    });

    it('names a loaded encounter subject by its memorable label when named', () => {
        expect(display.getSubjectName(new NamedPatient('patient-a', 'The Wolf Man'))).toBe('The Wolf Man');
    });

    it('names a loaded encounter subject by its pseudonym when numbered', () => {
        expect(display.getSubjectName(new NumberedPatient('patient-a', 3))).toBe(display.getPseudonym(3));
    });

    it('falls back to the generic subject label when the encounter has no subject', () => {
        expect(display.getSubjectName(null)).toBe(
            localized((translation) => translation.encounterScreen.defaultPatientName()),
        );
    });

    it('maps an earlier encounter to a sheet row', () => {
        const row = display.getRow(OLDEST, 'Opening words', true, NEWEST, false);

        expect(row.id).toBe('enc-old');
        expect(row.meta).toBe('30 min · 59 days before');
        expect(row.excerpt).toBe('Opening words');
        expect(row.isReadable).toBe(true);
    });

    it('tells no distance between two encounters of the same day', () => {
        const row = display.getRow(OLDEST, '', false, OLDEST, true);

        expect(row.meta).toBe('30 min');
        expect(row.isReadable).toBe(false);
    });

    it('summarises a patient with its last encounter date and count', () => {
        const summary = display.getSummary(
            'patient-a',
            new NumberedPatient('patient-a', 2),
            [NEWEST, OLDEST],
            false,
        );

        expect(summary.id).toBe('patient-a');
        expect(summary.name).toBe(display.getPseudonym(2));
        expect(summary.patientInitial).toBe(display.getInitial(display.getPseudonym(2)));
        expect(summary.lastSeen).toBe(
            NEWEST.getCreatedAt().local().format(localized((translation) => translation.patientList.dateFormat())),
        );
        expect(summary.meta).toBe(display.getNbEncountersLabel(2));
        expect(summary.status).toBe(PatientStatus.None);
        expect(summary.statusLabel).toBe('');
    });

    it('summarises a patient without any identity with the generic subject label', () => {
        const summary = display.getSummary('patient-a', null, [], false);

        expect(summary.name).toBe(
            localized((translation) => translation.encounterScreen.defaultPatientName()),
        );
    });

    it('summarises a patient by its memorable label when one is set', () => {
        const summary = display.getSummary(
            'patient-a',
            new NamedPatient('patient-a', 'The Wolf Man'),
            [NEWEST],
            false,
        );

        expect(summary.name).toBe('The Wolf Man');
    });

    it('marks a patient whose encounters still wait for their passes as analysing', () => {
        const summary = display.getSummary('patient-a', new NumberedPatient('patient-a', 1), [NEWEST], true);

        expect(summary.status).toBe(PatientStatus.Analysing);
        expect(summary.statusLabel).toBe(localized((translation) => translation.patientList.analysing()));
    });

    it('marks a patient flagged as a new voice to confirm', () => {
        const summary = display.getSummary(
            'patient-a',
            new NumberedPatient('patient-a', 1),
            [NEWEST],
            false,
            true,
        );

        expect(summary.status).toBe(PatientStatus.NewVoice);
        expect(summary.statusLabel).toBe(localized((translation) => translation.patientList.newVoice()));
    });

    it('keeps a confirmed single-encounter patient without new-voice status', () => {
        const summary = display.getSummary('patient-a', new NumberedPatient('patient-a', 1), [NEWEST], false);

        expect(summary.status).toBe(PatientStatus.None);
        expect(summary.statusLabel).toBe('');
    });

    it('leaves the last seen label empty without encounters', () => {
        expect(display.getSummary('patient-a', new NumberedPatient('patient-a', 1), [], false).lastSeen).toBe('');
    });

    it('reads the first and last initials of a displayed name', () => {
        expect(display.getInitial('The Wolf Man')).toBe('TM');
    });

    it('reads the first and last initials of a memorable label', () => {
        expect(display.getInitial('Musique douce')).toBe('MD');
        expect(display.getInitial('Monde fragile')).toBe('MF');
        expect(display.getInitial('Famille moderne')).toBe('FM');
        expect(display.getInitial('Deuil et ombre')).toBe('DO');
    });

    it('keeps the accent of a name opening on an accented capital', () => {
        expect(display.getInitial('Émergence nouvelles')).toBe('ÉN');
    });

    it('reads the first and last initials of a label opening on a ligature', () => {
        expect(display.getInitial('Cœur pur')).toBe('CP');
    });

    it('reads the two first letters of a single-word name', () => {
        expect(display.getInitial('lotus')).toBe('LO');
    });

    it('reads one letter from a single-letter name', () => {
        expect(display.getInitial('A')).toBe('A');
    });

    it('returns an empty initial for a blank name', () => {
        expect(display.getInitial('   ')).toBe('');
    });

    it('titles the last encounter with its day and duration', () => {
        expect(display.getLastTitle(NEWEST, false)).toBe('Sunday 1 Mar · 50 min');
        expect(display.getLastTitle(NEWEST, true)).toBe('Sunday 1 Mar 2026 · 50 min');
    });
});
