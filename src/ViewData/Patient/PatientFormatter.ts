import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { Fact } from '@/Components/DataDisplay';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import type { TranslationFunctions } from '@/Localization';
import { Localization } from '@/Localization';
import { EncounterScreenFormatter } from '../Encounter/EncounterScreenFormatter';
import { EncounterRow } from './EncounterRow';
import { PatientStatus } from './PatientStatus';
import { PatientSummary } from './PatientSummary';

dayjs.extend(relativeTime);

/**
 * PatientFormatter - the patients wording: no name exists on the device, so a
 * patient reads as a numbered pseudonym (its creation rank); dates, encounter
 * counts and durations follow the app locale.
 */
export class PatientFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly encounterScreenFormatter: EncounterScreenFormatter,
    ) {}

    /** The ago label of the last encounter ('3 days ago'). */
    public getAgoOf(createdAt: Dayjs, now: Dayjs): string {
        return createdAt.from(now);
    }

    /** The sheet's facts: first encounter, cumulated and average duration; none without encounters. */
    public getFactsOf(encountersNewestFirst: readonly Encounter[]): Fact[] {
        const firstEncounter = encountersNewestFirst[encountersNewestFirst.length - 1];
        if (firstEncounter === undefined) {
            return [];
        }
        const patientSheet = this.translationFunctions().patientSheet;
        const totalDurationMs = encountersNewestFirst.reduce(
            (total, encounter) => total + encounter.getTotalDuration(),
            0,
        );

        return [
            new Fact(patientSheet.firstEncounter(), this.getSheetDateOf(firstEncounter.getCreatedAt())),
            new Fact(patientSheet.total(), this.encounterScreenFormatter.getDurationOf(totalDurationMs)),
            new Fact(
                patientSheet.average(),
                this.encounterScreenFormatter.getDurationOf(totalDurationMs / encountersNewestFirst.length),
            ),
        ];
    }

    public getNbEncountersLabelOf(nbEncounters: number): string {
        const patientList = this.translationFunctions().patientList;

        return nbEncounters === 1 ? patientList.encounterOne() : patientList.encounterMany({ nb: nbEncounters });
    }

    /** The displayed name of a subject: its memorable label when the therapist
     * gave one, the numbered pseudonym of its creation rank otherwise. */
    public getDisplayNameOf(rank: number, memorableLabel: string | null = null): string {
        const trimmed = (memorableLabel ?? '').trim();
        if (trimmed !== '') {
            return trimmed;
        }

        return this.getPseudonymOf(rank);
    }

    /** The pseudonym of the patient at this 1-based creation rank ('Subject 3'). */
    public getPseudonymOf(rank: number): string {
        return this.translationFunctions().patientList.pseudonym({ number: rank });
    }

    /** The sheet's voice-recognition line, singular for one encounter. */
    public getRecognisedLabelOf(nbEncounters: number): string {
        const patientSheet = this.translationFunctions().patientSheet;

        return nbEncounters === 1 ? patientSheet.recognisedOne() : patientSheet.recognised({ count: nbEncounters });
    }

    /** One earlier encounter of the sheet: date, duration and the transcript's opening words. */
    public getRowOf(encounter: Encounter, excerpt: string): EncounterRow {
        return new EncounterRow(
            encounter.getUuid(),
            this.getSheetDateOf(encounter.getCreatedAt()),
            this.encounterScreenFormatter.getDurationOf(encounter.getTotalDuration()),
            excerpt,
        );
    }

    /** One row of the patients list; a provisional single-encounter patient reads as a new voice to confirm,
     * otherwise a patient whose encounters still wait for their passes reads as analysing. */
    public getSummaryOf(
        patientUuid: string,
        rank: number,
        encountersNewestFirst: readonly Encounter[],
        isAnalysing: boolean,
        isConfirmed = true,
        memorableLabel: string | null = null,
    ): PatientSummary {
        const patientList = this.translationFunctions().patientList;
        const lastEncounter = encountersNewestFirst[0];
        const isNewVoice = !isConfirmed && encountersNewestFirst.length === 1;
        let status = PatientStatus.None;
        if (isNewVoice) {
            status = PatientStatus.NewVoice;
        } else if (isAnalysing) {
            status = PatientStatus.Analysing;
        }
        let statusLabel = '';
        if (status === PatientStatus.NewVoice) {
            statusLabel = patientList.newVoice();
        } else if (status === PatientStatus.Analysing) {
            statusLabel = patientList.analysing();
        }

        return new PatientSummary(
            patientUuid,
            this.getDisplayNameOf(rank, memorableLabel),
            lastEncounter === undefined ? '' : lastEncounter.getCreatedAt().local().format(patientList.dateFormat()),
            this.getNbEncountersLabelOf(encountersNewestFirst.length),
            status,
            statusLabel,
        );
    }

    /** The last encounter's heading, in the encounter fiche's wording. */
    public getTitleOf(encounter: Encounter): string {
        return this.encounterScreenFormatter.getTitleOf(encounter.getCreatedAt());
    }

    /** The stored dayjs reads in UTC (DayjsType): the sheet's dates are the
     * reader's local clock. */
    private getSheetDateOf(createdAt: Dayjs): string {
        return createdAt.local().format(this.translationFunctions().patientSheet.dateFormat());
    }

    private translationFunctions(): TranslationFunctions {
        return this.localization.getTranslationFunctions(this.localization.getLocale());
    }
}

Container.register(
    PatientFormatter,
    () => new PatientFormatter(Container.get(Localization), Container.get(EncounterScreenFormatter)),
);
