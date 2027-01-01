import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity';
import { PatientNotFoundException } from '@/Exception';
import { HabitStatus, ProsodyMeasure, VoiceHistory, VoiceHistoryLoader } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { PatientRepository } from '@/Repository/PatientRepository';
import { PatientIdentityReader } from '@/Service/PatientIdentityReader';
import { LoadedVoiceHistory } from './Value/LoadedVoiceHistory';

/** VoiceHistoryScreenLoader - reads the voice history screen's facts: the
 * patient's subject reading and its voice series anchored on one encounter. */
export class VoiceHistoryScreenLoader {
    public constructor(
        private readonly patientRepository: PatientRepository,
        private readonly encounterRepository: EncounterRepository,
        private readonly voiceHistoryLoader: VoiceHistoryLoader,
        private readonly identityReader: PatientIdentityReader,
    ) {}

    public async load(patientUuid: string, referenceEncounterUuid?: string): Promise<LoadedVoiceHistory> {
        const patient = await this.patientRepository.findOne({ uuid: patientUuid });
        if (patient === null) {
            throw new PatientNotFoundException(patientUuid);
        }
        const encounterPatient = await this.identityReader.readFor(patient);
        const encounters = await this.encounterRepository.findByPatient(patientUuid);
        const history = await this.loadHistory(encounters, referenceEncounterUuid);

        return new LoadedVoiceHistory(encounterPatient, history);
    }

    private async loadHistory(
        encounters: readonly Encounter[],
        referenceEncounterUuid?: string,
    ): Promise<VoiceHistory> {
        const reference = VoiceHistoryScreenLoader.getReference(encounters, referenceEncounterUuid);
        if (reference === null) {
            return new VoiceHistory(new Map(), new HabitStatus(0, 0, false), '');
        }

        return this.voiceHistoryLoader.load(reference, ProsodyMeasure.HABIT_MONITORED_MEASURES);
    }

    private static getReference(encounters: readonly Encounter[], encounterUuid?: string): Encounter | null {
        if (encounters.length === 0) {
            return null;
        }
        if (encounterUuid === undefined) {
            return encounters[0] ?? null;
        }

        return encounters.find((encounter) => encounter.getUuid() === encounterUuid) ?? encounters[0] ?? null;
    }
}

Container.register(
    VoiceHistoryScreenLoader,
    () =>
        new VoiceHistoryScreenLoader(
            Container.get(PatientRepository),
            Container.get(EncounterRepository),
            Container.get(VoiceHistoryLoader),
            Container.get(PatientIdentityReader),
        ),
);
