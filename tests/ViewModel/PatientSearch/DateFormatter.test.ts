import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { DateFormatter } from '@/ViewModel/PatientSearch/DateFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const display = new DateFormatter(localization);

const ENCOUNTER_YEAR = dayjs().year();

const encounterOf = (uuid: string, iso: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(iso) });

const dateLabelOf = (iso: string): string => dayjs.utc(iso).local().format(LL.patientList.dateFormat());

const dateLabelWithYearOf = (iso: string): string =>
    dayjs.utc(iso).local().format(LL.patientList.dateFormatWithYear());

const sentenceLabelOf = (iso: string): string => {
    const label = dateLabelOf(iso);

    return label.endsWith('.') ? label.slice(0, -1) : label;
};

describe('DateFormatter', () => {
    it('labels a created date with the patient date format in the reader local clock', () => {
        expect(display.getDateLabel(dayjs.utc('2026-06-24T10:00:00Z'))).toBe(dateLabelOf('2026-06-24T10:00:00Z'));
    });

    it('spells out the year when asked to', () => {
        expect(display.getDateLabel(dayjs.utc('2026-06-24T10:00:00Z'), true)).toBe(
            dateLabelWithYearOf('2026-06-24T10:00:00Z'),
        );
    });

    it('drops the terminal period of an abbreviated month inside a sentence', () => {
        const iso = `${ENCOUNTER_YEAR}-11-04T10:00:00Z`;

        expect(display.getSentenceDateLabel(dayjs.utc(iso))).toBe(sentenceLabelOf(iso));
    });

    it('keeps a month label that carries no period inside a sentence', () => {
        const iso = `${ENCOUNTER_YEAR}-06-24T10:00:00Z`;

        expect(display.getSentenceDateLabel(dayjs.utc(iso))).toBe(sentenceLabelOf(iso));
    });

    it('spells out the year inside a sentence when asked to', () => {
        expect(display.getSentenceDateLabel(dayjs.utc('2026-11-04T10:00:00Z'), true)).toBe(
            dateLabelWithYearOf('2026-11-04T10:00:00Z'),
        );
    });

    it('reads the first and last date labels of the mapped encounters', () => {
        const firstIso = `${ENCOUNTER_YEAR}-06-24T10:00:00Z`;
        const lastIso = `${ENCOUNTER_YEAR}-11-04T10:00:00Z`;
        const range = display.getDateRange(
            ['enc-2', 'enc-1'],
            new Map([['enc-1', encounterOf('enc-1', firstIso)], ['enc-2', encounterOf('enc-2', lastIso)]]),
        );

        expect(range?.firstLabel).toBe(sentenceLabelOf(firstIso));
        expect(range?.lastLabel).toBe(sentenceLabelOf(lastIso));
        expect(range?.isSingleDay()).toBe(false);
    });

    it('collapses to a single-day range when every encounter shares the same date', () => {
        const iso = `${ENCOUNTER_YEAR}-06-24T10:00:00Z`;
        const range = display.getDateRange(['enc-1'], new Map([['enc-1', encounterOf('enc-1', iso)]]));

        expect(range?.firstLabel).toBe(sentenceLabelOf(iso));
        expect(range?.isSingleDay()).toBe(true);
    });

    it('spells out the year on a range that leaves the current year', () => {
        const iso = `${ENCOUNTER_YEAR - 1}-06-24T10:00:00Z`;
        const range = display.getDateRange(['enc-1'], new Map([['enc-1', encounterOf('enc-1', iso)]]));

        expect(range?.firstLabel).toBe(dateLabelWithYearOf(iso));
    });

    it('honors an explicit year decision on a range', () => {
        const iso = `${ENCOUNTER_YEAR}-06-24T10:00:00Z`;
        const range = display.getDateRange(
            ['enc-1'],
            new Map([['enc-1', encounterOf('enc-1', iso)]]),
            false,
        );

        expect(range?.firstLabel).toBe(sentenceLabelOf(iso));
    });

    it('returns no range when no encounter is mapped', () => {
        expect(display.getDateRange(['enc-missing'], new Map())).toBeNull();
    });

    it('shows the year when the dates span several civil years', () => {
        expect(
            display.isYearShown([dayjs.utc(`${ENCOUNTER_YEAR - 2}-01-01T10:00:00Z`), dayjs.utc(`${ENCOUNTER_YEAR}-01-01T10:00:00Z`)]),
        ).toBe(true);
    });

    it('shows the year when every date sits in a year other than the current one', () => {
        expect(display.isYearShown([dayjs.utc(`${ENCOUNTER_YEAR - 1}-01-01T10:00:00Z`)])).toBe(true);
    });

    it('hides the year when every date sits in the current year', () => {
        expect(
            display.isYearShown([dayjs.utc(`${ENCOUNTER_YEAR}-01-01T10:00:00Z`), dayjs.utc(`${ENCOUNTER_YEAR}-06-01T10:00:00Z`)]),
        ).toBe(false);
    });

    it('hides the year without any date', () => {
        expect(display.isYearShown([])).toBe(false);
    });
});
