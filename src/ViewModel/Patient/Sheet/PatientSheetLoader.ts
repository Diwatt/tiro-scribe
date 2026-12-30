import { Container } from '@/Core/Container';
import type { Encounter, EncounterSummary, Patient } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import type { EncounterReadiness } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { EncounterReadinessReader } from '@/Service/EncounterReadinessReader';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { LoadedPatientEncounter } from './Value/LoadedPatientEncounter';
import { LoadedPatientSheet } from './Value/LoadedPatientSheet';

/**
 * PatientSheetLoader - reads everything one patient's sheet shows: the
 * patient, its encounters newest first with their transcript excerpt and
 * readiness, and the complete summary of the last one. Throws
 * PatientNotFoundException when the patient is gone.
 */
export class PatientSheetLoader {
    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly readinessReader: EncounterReadinessReader,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async load(patientUuid: string): Promise<LoadedPatientSheet> {
        const patients = await this.patientRepository.findAllInCreationOrder();
        const patient = this.requirePatient(patients, patientUuid);
        const subject = this.identityReader.readAll(patients).get(patientUuid) ?? null;
        const encounters = await this.encounterRepository.findByPatient(patientUuid);
        const readinessById = await this.readinessReader.readAll(encounters);
        const loadedEncounters = await this.getLoadedEncounters(encounters, readinessById);
        const lastEncounter = loadedEncounters[0]?.encounter;

        return new LoadedPatientSheet(
            patientUuid,
            subject,
            patient.getIsConfirmed(),
            patient.getMemorableLabel(),
            loadedEncounters,
            await this.getLastSummary(lastEncounter),
        );
    }

    private async getLastSummary(lastEncounter: Encounter | undefined): Promise<EncounterSummary | null> {
        if (lastEncounter === undefined) {
            return null;
        }

        return this.encounterRepository.findEncounterSummary(lastEncounter.getUuid());
    }

    /** The encounters with the transcript's opening words, empty while a session waits for its passes. */
    private async getLoadedEncounters(
        encounters: readonly Encounter[],
        readinessById: ReadonlyMap<string, EncounterReadiness>,
    ): Promise<LoadedPatientEncounter[]> {
        const loaded: LoadedPatientEncounter[] = [];
        for (const encounter of encounters) {
            const transcription = await this.encounterRepository.findTranscription(encounter);
            loaded.push(
                new LoadedPatientEncounter(
                    encounter,
                    transcription?.getOpeningWords() ?? '',
                    readinessById.get(encounter.getUuid())?.isReadable ?? false,
                ),
            );
        }

        return loaded;
    }

    private requirePatient(patients: readonly Patient[], patientUuid: string): Patient {
        const patient = patients.find((candidate) => candidate.getUuid() === patientUuid);
        if (patient === undefined) {
            throw new PatientNotFoundException(patientUuid);
        }

        return patient;
    }
}

Container.register(
    PatientSheetLoader,
    () =>
        new PatientSheetLoader(
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(EncounterReadinessReader),
            Container.get(PatientIdentityReader),
        ),
);
