import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { EncounterExportResult } from './Value/EncounterExportResult';

/**
 * EncounterExport - dumps the encounters' vad phrase map and native
 * speech-track statements to one JSON file under Documents/exports, for an adb
 * pull from a debug build. The console owns the file.
 */
export class EncounterExport {
    public static readonly FORMAT = 'tiro-encounter-export-v1';

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly speechTrackStatementRepository: SpeechTrackStatementRepository,
        private readonly logger: AppLogger,
    ) {}

    public async exportFor(encounters: readonly Encounter[]): Promise<EncounterExportResult> {
        const entries = await Promise.all(encounters.map((encounter) => this.buildEntry(encounter)));
        const nbPhrases = entries.reduce((total, entry) => total + entry.spokenPhrases.length, 0);
        const nbStatements = entries.reduce((total, entry) => total + entry.speechTrackStatements.length, 0);
        const filePath = this.getFilePath(encounters);
        await this.write(filePath, {
            format: EncounterExport.FORMAT,
            exportedAtMs: Date.now(),
            encounters: entries,
        });
        this.logger.debug('[EncounterExport] export written', { filePath, nbEncounters: entries.length });

        return new EncounterExportResult(filePath, entries.length, nbPhrases, nbStatements);
    }

    private async buildEntry(encounter: Encounter) {
        const encounterId = encounter.getUuid();
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        const statements = await this.speechTrackStatementRepository.findByEncounter(encounterId);

        return {
            encounter: {
                uuid: encounterId,
                status: encounter.getStatus(),
                totalDurationMs: encounter.getTotalDuration(),
                languageTag: encounter.getLanguageTag(),
                liveVadCoveredMs: encounter.getLiveVadCoveredMs(),
            },
            spokenPhrases: phrases.map((phrase) => ({
                startMs: phrase.getStartMs(),
                endMs: phrase.getEndMs(),
                modelVersion: phrase.getModelVersion(),
            })),
            speechTrackStatements: statements.map((statement) => ({
                sourceId: statement.getSourceId(),
                mode: statement.getMode(),
                originMs: statement.getOriginMs(),
                startMs: statement.getStartMs(),
                endMs: statement.getEndMs(),
                text: statement.getText(),
                nbWords: statement.getWords().length,
            })),
        };
    }

    private getFilePath(encounters: readonly Encounter[]): string {
        const suffix = encounters.length === 1 ? encounters[0].getUuid() : `${encounters.length}-encounters-${Date.now()}`;

        return `${Paths.document.uri.replace('file://', '')}exports/encounter-export-${suffix}.json`;
    }

    private async write(filePath: string, payload: object): Promise<void> {
        const file = new File(`file://${filePath}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await file.write(JSON.stringify(payload, null, 2));
    }
}

Container.register(
    EncounterExport,
    () =>
        new EncounterExport(
            Container.get(SpokenPhraseRepository),
            Container.get(SpeechTrackStatementRepository),
            Container.get(AppLogger),
        ),
);
