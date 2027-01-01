import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterPatient } from '@/Entity';
import { EncounterPatientVerdict } from '@/Entity';
import { Localization } from '@/Localization';
import { Fact } from '@/ViewModel/Patient/Value/Fact';
import { PastEncounterView } from '../Patient/Sheet/Value/PastEncounterView';
import { PatientStatus } from '../Patient/Value/PatientStatus';
import { PatientPreviewView } from '../Patient/Value/PatientPreviewView';
import { EncounterHeadingFormatter } from './EncounterHeadingFormatter';

dayjs.extend(relativeTime);

/**
 * PatientFormatter - the patients wording: no name exists on the device, so a
 * patient reads as a numbered pseudonym (its creation rank); dates, encounter
 * counts and durations follow the app locale.
 */
export class PatientFormatter {
    public constructor(
        private readonly localization: Localization,
        private readonly headingFormatter: EncounterHeadingFormatter,
    ) {}

    /** The ago label of the last encounter ('3 days ago'). */
    public getAgo(createdAt: Dayjs, now: Dayjs): string {
        return createdAt.from(now);
    }

    /** The sheet's facts: first encounter, average rhythm, cumulated and average duration; none without encounters. */
    public getFacts(encountersNewestFirst: readonly Encounter[]): Fact[] {
        const firstEncounter = encountersNewestFirst[encountersNewestFirst.length - 1];
        if (firstEncounter === undefined) {
            return [];
        }
        const patientSheet = this.localization.getLL().patientSheet;
        const totalDurationMs = encountersNewestFirst.reduce(
            (total, encounter) => total + encounter.getTotalDuration(),
            0,
        );

        return [
            new Fact(patientSheet.firstEncounter(), this.getSheetDate(firstEncounter.getCreatedAt())),
            ...this.getRhythmFacts(encountersNewestFirst),
            new Fact(patientSheet.total(), this.headingFormatter.getTotalDuration(totalDurationMs)),
            new Fact(
                patientSheet.average(),
                this.headingFormatter.getDuration(totalDurationMs / encountersNewestFirst.length),
            ),
        ];
    }

    public getNbEncountersLabel(nbEncounters: number): string {
        const patientList = this.localization.getLL().patientList;

        return nbEncounters === 1 ? patientList.encounterOne() : patientList.encounterMany({ nb: nbEncounters });
    }

    /** The name a loaded encounter's subject reads by: the label the therapist gave
     * its patient, the patient's numbered pseudonym, or the generic subject label
     * while no patient is attached. */
    public getPatientName(patient: EncounterPatient | null): string {
        if (patient === null) {
            return this.localization.getLL().encounterScreen.defaultPatientName();
        }
        if (patient.verdict === EncounterPatientVerdict.Named) {
            return patient.label;
        }

        return this.getPseudonym(patient.patientRank);
    }

    /** The two letters shown on the patient avatar: the first letter of the first
     * and of the last word, or the first two letters of a single-word name. */
    public getInitial(displayName: string): string {
        const words = displayName.trim().split(' ').filter((word) => word !== '');
        const firstWord = words[0];
        if (firstWord === undefined) {
            return '';
        }
        if (words.length === 1) {
            return firstWord.slice(0, 2).toUpperCase();
        }

        return `${firstWord.charAt(0)}${(words[words.length - 1] as string).charAt(0)}`.toUpperCase();
    }

    /** The pseudonym of the patient at this 1-based creation rank ('Subject 3'). */
    public getPseudonym(rank: number): string {
        return this.localization.getLL().patientList.pseudonym({ number: rank });
    }

    /** Under the subject's name: the encounters, since when, and about how often. */
    public getHistoryLabel(encountersNewestFirst: readonly Encounter[], isYearShown: boolean): string {
        const first = encountersNewestFirst[encountersNewestFirst.length - 1];
        if (first === undefined) {
            return '';
        }
        const patientSheet = this.localization.getLL().patientSheet;
        const month = first
            .getCreatedAt()
            .local()
            .format(isYearShown ? patientSheet.monthYearFormat() : patientSheet.monthFormat());
        if (encountersNewestFirst.length === 1) {
            return patientSheet.sinceOne({ month });
        }
        const since = patientSheet.sinceMany({ count: encountersNewestFirst.length, month });
        const nbDays = this.getNbRhythmDays(encountersNewestFirst);

        return nbDays <= 1
            ? patientSheet.sinceRhythmDay({ since })
            : patientSheet.sinceRhythmDays({ since, count: nbDays });
    }

    /** The last encounter put forward: its day and its duration. */
    public getLastTitle(encounter: Encounter, isYearShown: boolean): string {
        const patientSheet = this.localization.getLL().patientSheet;
        const day = encounter
            .getCreatedAt()
            .local()
            .format(isYearShown ? patientSheet.lastYearFormat() : patientSheet.lastFormat());

        return `${EncounterHeadingFormatter.capitalizeFirst(day)} · ${this.headingFormatter.getDuration(encounter.getTotalDuration())}`;
    }

    /** One earlier encounter of the sheet: day, duration with the days before the next one, opening words. */
    public getRow(
        encounter: Encounter,
        excerpt: string,
        isReadable: boolean,
        next: Encounter,
        isYearShown: boolean,
    ): PastEncounterView {
        const patientSheet = this.localization.getLL().patientSheet;
        const day = encounter.getCreatedAt().local();
        const duration = this.headingFormatter.getDuration(encounter.getTotalDuration());
        const nbDays = next.getCreatedAt().local().startOf('day').diff(day.startOf('day'), 'day');

        return new PastEncounterView(
            encounter.getUuid(),
            EncounterHeadingFormatter.capitalizeFirst(
                day.format(isYearShown ? patientSheet.rowYearFormat() : patientSheet.rowFormat()),
            ),
            nbDays === 0 ? duration : patientSheet.daysBefore({ duration, count: nbDays }),
            excerpt,
            false,
            isReadable,
        );
    }

    /** One row of the patients list; a provisional single-encounter patient reads as a new voice to confirm,
     * otherwise a patient whose encounters still wait for their passes reads as analysing. */
    public getSummary(
        patientUuid: string,
        patient: EncounterPatient | null,
        encountersNewestFirst: readonly Encounter[],
        isAnalysing: boolean,
        isNewVoice = false,
    ): PatientPreviewView {
        const patientList = this.localization.getLL().patientList;
        const lastEncounter = encountersNewestFirst[0];
        const displayName = this.getPatientName(patient);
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

        return new PatientPreviewView(
            patientUuid,
            displayName,
            this.getInitial(displayName),
            lastEncounter === undefined ? '' : lastEncounter.getCreatedAt().local().format(patientList.dateFormat()),
            this.getNbEncountersLabel(encountersNewestFirst.length),
            status,
            statusLabel,
        );
    }

    private getNbRhythmDays(encountersNewestFirst: readonly Encounter[]): number {
        const newest = encountersNewestFirst[0] as Encounter;
        const oldest = encountersNewestFirst[encountersNewestFirst.length - 1] as Encounter;
        const nbDays = newest.getCreatedAt().diff(oldest.getCreatedAt(), 'day', true);

        return Math.round(nbDays / (encountersNewestFirst.length - 1));
    }

    /** No rhythm under two encounters. */
    private getRhythmFacts(encountersNewestFirst: readonly Encounter[]): Fact[] {
        if (encountersNewestFirst.length < 2) {
            return [];
        }
        const patientSheet = this.localization.getLL().patientSheet;
        const count = this.getNbRhythmDays(encountersNewestFirst);

        return [
            new Fact(patientSheet.rhythm(), count <= 1 ? patientSheet.rhythmDay() : patientSheet.rhythmDays({ count })),
        ];
    }

    /** The stored dayjs reads in UTC (DayjsType): the sheet's dates are the
     * reader's local clock. */
    private getSheetDate(createdAt: Dayjs): string {
        return createdAt.local().format(this.localization.getLL().patientSheet.dateFormat());
    }
}

Container.register(
    PatientFormatter,
    () => new PatientFormatter(Container.get(Localization), Container.get(EncounterHeadingFormatter)),
);
