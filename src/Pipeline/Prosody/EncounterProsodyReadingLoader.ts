import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import { EncounterProsodyAnalyzer } from './EncounterProsodyAnalyzer';
import type { EncounterProsodyReading } from './Value/EncounterProsodyReading';

/**
 * EncounterProsodyReadingLoader - loads what one encounter's prosody reading needs
 * (its prosody rows, its current speech turns and its vad phrase map) and hands
 * them to the prosody analyzer. The current transcription is the truth for the speaker
 * labels: a corrected label recomputes the reading without touching the rows.
 */
export class EncounterProsodyReadingLoader {
    public constructor(
        private readonly encounterRepository: EncounterRepository,
        private readonly turnProsodyMetricsRepository: TurnProsodyMetricsRepository,
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly analyzer: EncounterProsodyAnalyzer,
    ) {}

    public async read(encounter: Encounter): Promise<EncounterProsodyReading> {
        const encounterId = encounter.getUuid();
        const rows = await this.turnProsodyMetricsRepository.findByEncounter(encounterId);
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const turns = transcription?.getSpeechTurns() ?? [];

        return this.analyzer.analyze(encounter, rows, turns, phrases);
    }
}

Container.register(
    EncounterProsodyReadingLoader,
    () =>
        new EncounterProsodyReadingLoader(
            Container.get(EncounterRepository),
            Container.get(TurnProsodyMetricsRepository),
            Container.get(SpokenPhraseRepository),
            Container.get(EncounterProsodyAnalyzer),
        ),
);
