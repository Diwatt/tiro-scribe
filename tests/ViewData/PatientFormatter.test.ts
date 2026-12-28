import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterScreenFormatter } from '@/ViewData/Encounter/EncounterScreenFormatter';
import { TurnTimingResolver } from '@/ViewData/Encounter/TurnTimingResolver';
import { PatientFormatter } from '@/ViewData/Patient/PatientFormatter';
import { PatientStatus } from '@/ViewData/Patient/PatientStatus';

dayjs.extend(utc);

const localization = new Localization();
const encounterScreenFormatter = new EncounterScreenFormatter(localization, new TurnTimingResolver());
const display = new PatientFormatter(localization, encounterScreenFormatter);

const localized = (label: (translation: TranslationFunctions) => string): string => {
    return label(localization.getTranslationFunctions(localization.getLocale()));
};

const makeEncounter = (uuid: string, createdAt: string, totalDuration: number): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(createdAt), totalDuration });

const NEWEST = makeEncounter('enc-new', '2026-03-01T10:00:00Z', 3_000_000);
const OLDEST = makeEncounter('enc-old', '2026-01-01T10:00:00Z', 1_800_000);

describe('PatientFormatter', () => {
    it('reads the last encounter relative to now', () => {
        expect(display.getAgoOf(dayjs.utc('2026-03-01T10:00:00Z'), dayjs.utc('2026-03-04T10:00:00Z'))).toBe(
            dayjs.utc('2026-03-01T10:00:00Z').from(dayjs.utc('2026-03-04T10:00:00Z')),
        );
    });

    it('lists first encounter, total and average durations', () => {
        const facts = display.getFactsOf([NEWEST, OLDEST]);

        expect(facts.map((fact) => fact.label)).toEqual([
            localized((translation) => translation.patientSheet.firstEncounter()),
            localized((translation) => translation.patientSheet.total()),
            localized((translation) => translation.patientSheet.average()),
        ]);
        expect(facts[0].value).toBe(
            OLDEST.getCreatedAt().local().format(localized((translation) => translation.patientSheet.dateFormat())),
        );
        expect(facts[1].value).toBe(encounterScreenFormatter.getDurationOf(4_800_000));
        expect(facts[2].value).toBe(encounterScreenFormatter.getDurationOf(2_400_000));
    });

    it('has no facts without encounters', () => {
        expect(display.getFactsOf([])).toEqual([]);
    });

    it('reads one encounter in the singular', () => {
        expect(display.getNbEncountersLabelOf(1)).toBe(localized((translation) => translation.patientList.encounterOne()));
    });

    it('reads several encounters in the plural', () => {
        expect(display.getNbEncountersLabelOf(4)).toBe(
            localized((translation) => translation.patientList.encounterMany({ nb: 4 })),
        );
    });

    it('reads the voice-recognition line in the singular for one encounter', () => {
        expect(display.getRecognisedLabelOf(1)).toBe(
            localized((translation) => translation.patientSheet.recognisedOne()),
        );
    });

    it('reads the voice-recognition line with the count for several encounters', () => {
        expect(display.getRecognisedLabelOf(3)).toBe(
            localized((translation) => translation.patientSheet.recognised({ count: 3 })),
        );
    });

    it('numbers the pseudonym with the creation rank', () => {
        expect(display.getPseudonymOf(3)).toBe(localized((translation) => translation.patientList.pseudonym({ number: 3 })));
    });

    it('names a subject by its memorable label when set', () => {
        expect(display.getDisplayNameOf(3, 'The Wolf Man')).toBe('The Wolf Man');
    });

    it('names a subject by its pseudonym when the memorable label is blank', () => {
        expect(display.getDisplayNameOf(3, '   ')).toBe(display.getPseudonymOf(3));
    });

    it('names a subject by its pseudonym when it has no memorable label', () => {
        expect(display.getDisplayNameOf(3, null)).toBe(display.getPseudonymOf(3));
    });

    it('maps an earlier encounter to a sheet row', () => {
        const row = display.getRowOf(OLDEST, 'Opening words');

        expect(row.id).toBe('enc-old');
        expect(row.meta).toBe(encounterScreenFormatter.getDurationOf(1_800_000));
        expect(row.excerpt).toBe('Opening words');
    });

    it('summarises a patient with its last encounter date and count', () => {
        const summary = display.getSummaryOf('patient-a', 2, [NEWEST, OLDEST], false);

        expect(summary.id).toBe('patient-a');
        expect(summary.name).toBe(display.getPseudonymOf(2));
        expect(summary.lastSeen).toBe(
            NEWEST.getCreatedAt().local().format(localized((translation) => translation.patientList.dateFormat())),
        );
        expect(summary.meta).toBe(display.getNbEncountersLabelOf(2));
        expect(summary.status).toBe(PatientStatus.None);
        expect(summary.statusLabel).toBe('');
    });

    it('summarises a patient by its memorable label when one is set', () => {
        const summary = display.getSummaryOf('patient-a', 2, [NEWEST], false, true, 'The Wolf Man');

        expect(summary.name).toBe('The Wolf Man');
    });

    it('marks a patient whose encounters still wait for their passes as analysing', () => {
        const summary = display.getSummaryOf('patient-a', 1, [NEWEST], true);

        expect(summary.status).toBe(PatientStatus.Analysing);
        expect(summary.statusLabel).toBe(localized((translation) => translation.patientList.analysing()));
    });

    it('marks an unconfirmed single-encounter patient as a new voice to confirm', () => {
        const summary = display.getSummaryOf('patient-a', 1, [NEWEST], false, false);

        expect(summary.status).toBe(PatientStatus.NewVoice);
        expect(summary.statusLabel).toBe(localized((translation) => translation.patientList.newVoice()));
    });

    it('keeps a confirmed single-encounter patient without new-voice status', () => {
        const summary = display.getSummaryOf('patient-a', 1, [NEWEST], false, true);

        expect(summary.status).toBe(PatientStatus.None);
        expect(summary.statusLabel).toBe('');
    });

    it('leaves the last seen label empty without encounters', () => {
        expect(display.getSummaryOf('patient-a', 1, [], false).lastSeen).toBe('');
    });

    it('titles the last encounter like the encounter fiche', () => {
        expect(display.getTitleOf(NEWEST)).toBe(encounterScreenFormatter.getTitleOf(NEWEST.getCreatedAt()));
    });
});
