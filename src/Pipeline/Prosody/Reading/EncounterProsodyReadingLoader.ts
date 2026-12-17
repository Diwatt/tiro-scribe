import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import { VoiceActivityTrace } from '../Quality/Value/VoiceActivityTrace';
import { EncounterProsodyReader } from './EncounterProsodyReader';
import type { EncounterProsodyMeasurement } from './Value/EncounterProsodyMeasurement';

/**
 * EncounterProsodyReadingLoader - loads what one encounter's prosody reading
 * needs (rows, current speech turns, persisted voice activity trace) and hands
 * them to the prosody reader. The current transcription is the truth for
 * speaker labels; a legacy quality row without trace reads as no trace.
 */
export class EncounterProsodyReadingLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly turnProsodyMetricsRepository: TurnProsodyMetricsRepository,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        private readonly reader: EncounterProsodyReader,
    ) {}

    public async read(encounter: Encounter): Promise<EncounterProsodyMeasurement> {
        const encounterId = encounter.getUuid();
        const rows = await this.turnProsodyMetricsRepository.findByEncounter(encounterId);
        const quality = await this.acousticQualityRepository.findByEncounter(encounterId);
        const trace = VoiceActivityTrace.fromJson(quality?.getVoiceActivityIntervals() ?? null);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const turns = transcription?.getSpeechTurns() ?? [];

        return this.reader
            .read(encounter, rows, turns, trace)
            .withAcousticQuality(quality?.getSignalToNoiseDb() ?? null, quality?.getDeviceModel() ?? '');
    }
}

Container.register(
    EncounterProsodyReadingLoader,
    () =>
        new EncounterProsodyReadingLoader(
            Container.get(EncounterRepository),
            Container.get(TurnProsodyMetricsRepository),
            Container.get(EncounterAcousticQualityRepository),
            Container.get(EncounterProsodyReader),
        ),
);
