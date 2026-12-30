import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { SubjectDateFormatter } from '@/ViewModel/SubjectSearch/SubjectDateFormatter';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const display = new SubjectDateFormatter(localization);

const encounterOf = (uuid: string, iso: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid, createdAt: dayjs.utc(iso) });

const dateLabelOf = (iso: string): string => dayjs.utc(iso).local().format(LL.patientList.dateFormat());

describe('SubjectDateFormatter', () => {
    it('labels a created date with the patient date format in the reader local clock', () => {
        expect(display.getDateLabel(dayjs.utc('2026-06-24T10:00:00Z'))).toBe(dateLabelOf('2026-06-24T10:00:00Z'));
    });

    it('reads the first and last date labels of the mapped encounters', () => {
        const range = display.getDateRange(
            ['enc-2', 'enc-1'],
            new Map([
                ['enc-1', encounterOf('enc-1', '2026-06-24T10:00:00Z')],
                ['enc-2', encounterOf('enc-2', '2026-11-04T10:00:00Z')],
            ]),
        );

        expect(range?.firstLabel).toBe(dateLabelOf('2026-06-24T10:00:00Z'));
        expect(range?.lastLabel).toBe(dateLabelOf('2026-11-04T10:00:00Z'));
        expect(range?.isSingleDay()).toBe(false);
    });

    it('collapses to a single-day range when every encounter shares the same date', () => {
        const range = display.getDateRange(
            ['enc-1'],
            new Map([['enc-1', encounterOf('enc-1', '2026-06-24T10:00:00Z')]]),
        );

        expect(range?.firstLabel).toBe(dateLabelOf('2026-06-24T10:00:00Z'));
        expect(range?.isSingleDay()).toBe(true);
    });

    it('returns no range when no encounter is mapped', () => {
        expect(display.getDateRange(['enc-missing'], new Map())).toBeNull();
    });
});
