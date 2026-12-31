import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { DateRange } from './Value/DateRange';

/**
 * DateFormatter - the encounter dates as the subject search screens
 * label them, and the first-to-last span of a set of encounters.
 */
export class DateFormatter {
    public constructor(private readonly localization: Localization) {}

    public getDateLabel(createdAt: Dayjs): string {
        return createdAt.local().format(this.localization.getLL().patientList.dateFormat());
    }

    public getDateRange(
        encounterIds: readonly string[],
        encountersById: ReadonlyMap<string, Encounter>,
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

        return new DateRange(
            this.getDateLabel(sortedDates[0] as Dayjs),
            this.getDateLabel(sortedDates[sortedDates.length - 1] as Dayjs),
        );
    }
}

Container.register(DateFormatter, () => new DateFormatter(Container.get(Localization)));
