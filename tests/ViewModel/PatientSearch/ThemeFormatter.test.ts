import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { ThemeFormatter } from '@/ViewModel/PatientSearch/ThemeFormatter';
import type { SampleContent } from '@/ViewModel/Preview/SampleContent';

dayjs.extend(utc);

const localization = new Localization();
const LL = localization.getLL();
const makeFormatter = (isShown = true): ThemeFormatter =>
    new ThemeFormatter(localization, { isShown: () => isShown } as SampleContent);
const encounterAt = (iso: string): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: iso, createdAt: dayjs.utc(iso) });
const JUNE = encounterAt('2026-06-15T10:00:00Z');
const NOVEMBER = encounterAt('2026-11-15T10:00:00Z');

describe('ThemeFormatter', () => {
    it('draws one bar per encounter over the months they span', () => {
        const section = makeFormatter().getSection([NOVEMBER, JUNE]);

        expect(section?.periodLabel).toBe(LL.synthesis.themePeriod({ first: 'June', last: 'November' }));
        expect(section?.themes).toHaveLength(3);
        expect(section?.themes[0]?.bars).toEqual([1, 1]);
        expect(section?.themes[1]?.countLabel).toBe(LL.synthesis.themeCount({ count: 1, total: 2 }));
    });

    it('names the month once when the encounters share it', () => {
        expect(makeFormatter().getSection([JUNE, JUNE])?.periodLabel).toBe('June');
    });

    it('shows nothing under two encounters', () => {
        expect(makeFormatter().getSection([JUNE])).toBeNull();
    });

    it('shows nothing in a delivered app', () => {
        expect(makeFormatter(false).getSection([NOVEMBER, JUNE])).toBeNull();
    });
});
