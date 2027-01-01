import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { Container } from '@/Core/Container';
import { Localization } from '@/Localization';
import { PatientFormatter } from '../../Wording/PatientFormatter';
import { EncounterPreviewView } from './Value/EncounterPreviewView';
import type { LoadedEncounterPreview } from './Value/LoadedEncounterPreview';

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
        const home = this.localization.getLL().homeScreen;
        const local = createdAt.local();
        const format = local.year() === now.local().year() ? home.recentDateFormat() : home.recentDateFormatOtherYear();

        return local.format(format);
    }

    /** One row of the home's recent list: the subject's displayed name (label
     * or pseudonym, generic without a patient), the date and the transcript's
     * opening words as the excerpt. */
    public getPreview(source: LoadedEncounterPreview, now: Dayjs = dayjs()): EncounterPreviewView {
        const patientName = this.patientFormatter.getPatientName(source.patient);

        return EncounterPreviewView.fromSource(
            source,
            patientName,
            this.patientFormatter.getInitial(patientName),
            this.getPreviewDate(source.createdAt, now),
        );
    }

    public getPreviews(sources: readonly LoadedEncounterPreview[]): EncounterPreviewView[] {
        return sources.map((source) => this.getPreview(source));
    }
}

Container.register(
    EncounterPreviewFormatter,
    () => new EncounterPreviewFormatter(Container.get(Localization), Container.get(PatientFormatter)),
);
