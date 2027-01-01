import { Container } from '@/Core/Container';
import { EncounterNotFoundException } from '@/Exception';
import { EncounterReadiness } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { QueueItemRepository } from '@/Repository/QueueItemRepository';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { LoadedNote } from './Value/LoadedNote';

/** NoteLoader - reads the encounter behind the notes: its date, subject and readable transcript. */
export class NoteLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly patientRepository: PatientRepository,
        private readonly queueItemRepository: QueueItemRepository,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async load(encounterUuid: string): Promise<LoadedNote> {
        const encounter = await this.encounterRepository.findOne({ uuid: encounterUuid });
        if (encounter === null) {
            throw new EncounterNotFoundException(encounterUuid);
        }
        const patientId = encounter.getPatientId();
        const patient = patientId === null ? null : await this.patientRepository.findOne({ uuid: patientId });
        const encounterPatient = patient === null ? null : await this.identityReader.readFor(patient);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const queueItems = await this.queueItemRepository.findByEncounter(encounterUuid);

        return new LoadedNote(
            encounter,
            encounterPatient,
            transcription?.getSpeechTurns() ?? [],
            EncounterReadiness.fromQueueItems(queueItems).isReadable,
        );
    }
}

Container.register(
    NoteLoader,
    () =>
        new NoteLoader(
            Container.get(EncounterRepository),
            Container.get(PatientRepository),
            Container.get(QueueItemRepository),
            Container.get(PatientIdentityReader),
        ),
);
