import dayjs, { type Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { Localization } from '@/Localization';
import { DateRange } from './Value/DateRange';

/**
 * DateFormatter - the encounter dates as the subject search screens
 * label them, and the first-to-last span of a set of encounters. The year is
 * spelled out from the moment the dates span several civil years or leave the
 * current one.
 */
export class DateFormatter {
    public constructor(private readonly localization: Localization) {}

    public getDateLabel(createdAt: Dayjs, isYearShown = false): string {
        const patientList = this.localization.getLL().patientList;
        const dateFormat = isYearShown ? patientList.dateFormatWithYear() : patientList.dateFormat();

        return createdAt.local().format(dateFormat);
    }

    public getDateRange(
        encounterIds: readonly string[],
        encountersById: ReadonlyMap<string, Encounter>,
        isYearShown?: boolean,
    ): DateRange | null {
        const dates: Dayjs[] = [];
        for (const encounterId of encounterIds) {
            const encounter = encountersById.get(encounterId);
            if (encounter !== undefined) {
                dates.push(encounter.getCreatedAt());
            }
        }
        if (dates.length === 0) {
            return null;
        }
        const sortedDates = [...dates].sort((first, second) => first.valueOf() - second.valueOf());
        const showYear = isYearShown ?? this.isYearShown(sortedDates);

        return new DateRange(
            this.getSentenceDateLabel(sortedDates[0] as Dayjs, showYear),
            this.getSentenceDateLabel(sortedDates[sortedDates.length - 1] as Dayjs, showYear),
        );
    }

    /** The date label as interpolated inside a sentence: its own terminal period
     * (abbreviated French months) never doubles the sentence's ('12 oct.'). */
    public getSentenceDateLabel(createdAt: Dayjs, isYearShown = false): string {
        const label = this.getDateLabel(createdAt, isYearShown);

        return label.endsWith('.') ? label.slice(0, -1) : label;
    }

    /** Whether the year must be spelled out: several civil years, or a year
     * other than the current one. */
    public isYearShown(dates: readonly Dayjs[]): boolean {
        const years = new Set(dates.map((date) => date.local().year()));

        return years.size > 1 || (years.size === 1 && !years.has(dayjs().year()));
    }
}

Container.register(DateFormatter, () => new DateFormatter(Container.get(Localization)));
