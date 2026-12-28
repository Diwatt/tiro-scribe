import type { Dayjs } from 'dayjs';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { SubjectDateRange } from './Value/SubjectDateRange';

/**
 * SubjectDateFormatter - the encounter dates as the subject search screens
 * label them, and the first-to-last span of a set of encounters.
 */
export class SubjectDateFormatter {
    public constructor(private readonly localization: Localization) {}

    public getDateLabel(createdAt: Dayjs): string {
        return createdAt.local().format(this.translationFunctions().patientList.dateFormat());
    }

    public getDateRange(
        encounterIds: readonly string[],
        encountersById: ReadonlyMap<string, Encounter>,
    ): SubjectDateRange | null {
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

        return new SubjectDateRange(
            this.getDateLabel(sortedDates[0] as Dayjs),
            this.getDateLabel(sortedDates[sortedDates.length - 1] as Dayjs),
        );
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(SubjectDateFormatter, () => new SubjectDateFormatter(Container.get(Localization)));
