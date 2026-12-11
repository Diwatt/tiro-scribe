import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { CollationDeltaFormatter, EncounterCollator, TurnAgreement } from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { EncounterExportResult } from './Value/EncounterExportResult';

/**
 * EncounterExport - dumps the encounters' vad phrase map, native speech-track
 * statements, collation and clinical summary to one JSON file under
 * Documents/exports, for an adb pull from a debug build. The console owns the file.
 */
export class EncounterExport {
    public static readonly FORMAT = 'tiro-encounter-export-v2';

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly speechTrackStatementRepository: SpeechTrackStatementRepository,
        private readonly encounterCollator: EncounterCollator,
        private readonly encounterRepository: EncounterRepository,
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
            collation: await this.buildCollation(encounter),
            summary: await this.buildSummary(encounter),
        };
    }

    /** The clinical summary the LLM pass persisted, null when the step never
     * ran or the model is absent: the facts carry the resolved turn identity. */
    private async buildSummary(encounter: Encounter) {
        const summary = await this.encounterRepository.findEncounterSummary(encounter.getUuid());
        if (summary === null) {
            return null;
        }

        return {
            isComplete: summary.isSummarized(),
            modelName: summary.getModelName(),
            modelVersion: summary.getModelVersion(),
            promptVersion: summary.getPromptVersion(),
            nbBlocks: summary.getBlocks().length,
            themes: summary.getThemes(),
            facts: summary.getFacts().map((fact) => ({
                text: fact.text,
                turnId: fact.turnId,
                startTime: fact.startTime,
                endTime: fact.endTime,
                speakerLabel: fact.speakerLabel,
            })),
        };
    }

    /** The collation section: the attributed reference turns enriched with every
     * native track, and the bounded delta the arbitration prompt appends. */
    private async buildCollation(encounter: Encounter) {
        const collated = await this.encounterCollator.collate(encounter);
        if (collated === null) {
            return null;
        }

        return {
            referenceSourceId: collated.referenceSourceId,
            locale: collated.locale,
            tracks: collated.tracks.map((track) => ({ sourceId: track.sourceId, mode: track.mode })),
            counts: {
                agreed: collated.getCountOf(TurnAgreement.Agreed),
                divergent: collated.getCountOf(TurnAgreement.Divergent),
                referenceOnly: collated.getCountOf(TurnAgreement.ReferenceOnly),
            },
            turns: collated.turns.map((turn) => ({
                id: turn.id,
                startMs: turn.startMs,
                endMs: turn.endMs,
                agreement: turn.getAgreement(),
                speakerLabel: turn.speakerLabel,
                text: turn.text,
                nbWords: turn.words.length,
                signals: turn.signals.map((signal) => ({
                    sourceId: signal.sourceId,
                    agreement: signal.agreement,
                    coverage: signal.coverage,
                    confidenceMean: signal.confidenceMean,
                })),
                variantReadings: turn.variantReadings.map((reading) => ({
                    referenceText: reading.referenceText,
                    variants: reading.variants.map((variant) => ({ sourceId: variant.sourceId, text: variant.text })),
                })),
            })),
            deltaText: CollationDeltaFormatter.getTextOf(collated),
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
            Container.get(EncounterCollator),
            Container.get(EncounterRepository),
            Container.get(AppLogger),
        ),
);
