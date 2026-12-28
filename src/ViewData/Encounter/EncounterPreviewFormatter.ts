import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { Container } from '@/Core/Container';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { PatientFormatter } from '../Patient/PatientFormatter';
import { EncounterPreview } from './EncounterPreview';
import type { EncounterPreviewSource } from './EncounterPreviewSource';

/**
 * EncounterPreviewFormatter - the home's recent encounter rows: the displayed
 * subject name, the day-and-time date and the opening words as the excerpt.
 */
export class EncounterPreviewFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly patientFormatter: PatientFormatter,
    ) {}

    /** The home row date: day and month with the time ('4 Nov · 17:00'), plus the
     * year when the encounter is not from the current year. */
    public getPreviewDate(createdAt: Dayjs, now: Dayjs = dayjs()): string {
        const home = this.translationFunctions().homeScreen;
        const local = createdAt.local();
        const format =
            local.year() === now.local().year() ? home.recentDateFormat() : home.recentDateFormatOtherYear();

        return local.format(format);
    }

    /** One row of the home's recent list: the subject's displayed name (label
     * or pseudonym, generic without a patient), the date and the transcript's
     * opening words as the excerpt. */
    public getPreview(source: EncounterPreviewSource, now: Dayjs = dayjs()): EncounterPreview {
        return EncounterPreview.fromSource(
            source,
            this.patientFormatter.getDisplayName(source.patientRank, source.memorableLabel),
            this.getPreviewDate(source.createdAt, now),
        );
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    EncounterPreviewFormatter,
    () => new EncounterPreviewFormatter(Container.get(Localization), Container.get(PatientFormatter)),
);
