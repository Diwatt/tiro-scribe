import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import { EncounterProsodyReader } from './EncounterProsodyReader';
import type { EncounterProsodyFacts } from './Value/EncounterProsodyFacts';

/**
 * EncounterProsodyReadingLoader - loads what one encounter's prosody reading
 * needs (rows, current speech turns, vad phrase map) and hands them to the
 * prosody reader. The current transcription is the truth for speaker labels.
 */
export class EncounterProsodyReadingLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly turnProsodyMetricsRepository: TurnProsodyMetricsRepository,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly reader: EncounterProsodyReader,
    ) {}

    public async read(encounter: Encounter): Promise<EncounterProsodyFacts> {
        const encounterId = encounter.getUuid();
        const rows = await this.turnProsodyMetricsRepository.findByEncounter(encounterId);
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const turns = transcription?.getSpeechTurns() ?? [];

        return this.reader.read(encounter, rows, turns, phrases);
    }
}

Container.register(
    EncounterProsodyReadingLoader,
    () =>
        new EncounterProsodyReadingLoader(
            Container.get(EncounterRepository),
            Container.get(TurnProsodyMetricsRepository),
            Container.get(SpokenPhraseRepository),
            Container.get(EncounterProsodyReader),
        ),
);
