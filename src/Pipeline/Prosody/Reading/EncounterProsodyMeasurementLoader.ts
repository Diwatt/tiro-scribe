import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';
import { VoiceActivityTrace } from '../Quality/Value/VoiceActivityTrace';
import { EncounterProsodyMeasurer } from './EncounterProsodyMeasurer';
import type { EncounterProsodyMeasurement } from './Value/EncounterProsodyMeasurement';

/**
 * EncounterProsodyMeasurementLoader - loads what one encounter's prosody measurement
 * needs (rows, current speech turns, persisted voice activity trace) and hands
 * them to the prosody measurer. The current transcription is the truth for
 * speaker labels; a legacy quality row without trace reads as no trace.
 */
export class EncounterProsodyMeasurementLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly turnProsodyRecordRepository: TurnProsodyRecordRepository,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        private readonly measurer: EncounterProsodyMeasurer,
    ) {}

    public async load(encounter: Encounter): Promise<EncounterProsodyMeasurement> {
        const encounterId = encounter.getUuid();
        const rows = await this.turnProsodyRecordRepository.findByEncounter(encounterId);
        const quality = await this.acousticQualityRepository.findByEncounter(encounterId);
        const trace = VoiceActivityTrace.fromJson(quality?.getVoiceActivityIntervals() ?? null);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const turns = transcription?.getSpeechTurns() ?? [];

        return this.measurer
            .read(encounter, rows, turns, trace)
            .withAcousticQuality(quality?.getSignalToNoiseDb() ?? null, quality?.getDeviceModel() ?? '');
    }
}

Container.register(
    EncounterProsodyMeasurementLoader,
    () =>
        new EncounterProsodyMeasurementLoader(
            Container.get(EncounterRepository),
            Container.get(TurnProsodyRecordRepository),
            Container.get(EncounterAcousticQualityRepository),
            Container.get(EncounterProsodyMeasurer),
        ),
);
