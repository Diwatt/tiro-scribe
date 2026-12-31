import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { Container } from '@/Core/Container';
import type { Encounter, EncounterPatient } from '@/Entity';
import { EncounterPatientVerdict } from '@/Entity';
import { Localization } from '@/Localization';
import { Fact } from '@/ViewModel/Patient/Value/Fact';
import { EncounterRow } from '../Patient/Sheet/Value/EncounterRow';
import { PatientStatus } from '../Patient/Value/PatientStatus';
import { PatientRowView } from '../Patient/Value/PatientRowView';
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

    /** The sheet's facts: first encounter, cumulated and average duration; none without encounters. */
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
            new Fact(patientSheet.total(), this.headingFormatter.getDuration(totalDurationMs)),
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
    public getSubjectName(subject: EncounterPatient | null): string {
        if (subject === null) {
            return this.localization.getLL().encounterScreen.defaultPatientName();
        }
        if (subject.verdict === EncounterPatientVerdict.Named) {
            return subject.label;
        }

        return this.getPseudonym(subject.patientRank);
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

    /** The sheet's voice-recognition line, singular for one encounter. */
    public getRecognisedLabel(nbEncounters: number): string {
        const patientSheet = this.localization.getLL().patientSheet;

        return nbEncounters === 1 ? patientSheet.recognisedOne() : patientSheet.recognised({ count: nbEncounters });
    }

    /** One earlier encounter of the sheet: date, duration and the transcript's opening words. */
    public getRow(encounter: Encounter, excerpt: string, isReadable = true): EncounterRow {
        return new EncounterRow(
            encounter.getUuid(),
            this.getSheetDate(encounter.getCreatedAt()),
            this.headingFormatter.getDuration(encounter.getTotalDuration()),
            excerpt,
            false,
            isReadable,
        );
    }

    /** One row of the patients list; a provisional single-encounter patient reads as a new voice to confirm,
     * otherwise a patient whose encounters still wait for their passes reads as analysing. */
    public getSummary(
        patientUuid: string,
        subject: EncounterPatient | null,
        encountersNewestFirst: readonly Encounter[],
        isAnalysing: boolean,
        isNewVoice = false,
    ): PatientRowView {
        const patientList = this.localization.getLL().patientList;
        const lastEncounter = encountersNewestFirst[0];
        const displayName = this.getSubjectName(subject);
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

        return new PatientRowView(
            patientUuid,
            displayName,
            this.getInitial(displayName),
            lastEncounter === undefined ? '' : lastEncounter.getCreatedAt().local().format(patientList.dateFormat()),
            this.getNbEncountersLabel(encountersNewestFirst.length),
            status,
            statusLabel,
        );
    }

    /** The last encounter's heading, in the encounter sheet's wording. */
    public getTitle(encounter: Encounter): string {
        return this.headingFormatter.getTitle(encounter.getCreatedAt());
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
