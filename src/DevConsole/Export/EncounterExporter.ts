import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { CollatedTranscript } from '@/Pipeline';
import {
    CollationDeltaFormatter,
    EncounterCollator,
    TranscriptDoubtFinder,
    TurnAgreement,
    WitnessReport,
    WitnessSignalKind,
} from '@/Pipeline';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { EncounterProsodyExporter } from './EncounterProsodyExporter';
import { EncounterExportResult } from './Value/EncounterExportResult';

/**
 * EncounterExporter - dumps the encounters' vad phrase map, native speech-track
 * statements, collation and clinical summary to one JSON file under
 * Documents/exports, for an adb pull from a debug build. The console owns the file.
 */
export class EncounterExporter {
    public static readonly FORMAT = 'tiro-encounter-export-v2';

    public constructor(
        private readonly spokenPhraseRepository: SpokenPhraseRepository,
        private readonly speechTrackStatementRepository: SpeechTrackStatementRepository,
        private readonly encounterCollator: EncounterCollator,
        private readonly transcriptWitness: TranscriptDoubtFinder,
        private readonly encounterRepository: EncounterRepository,
        private readonly prosodyExporter: EncounterProsodyExporter,
        private readonly logger: AppLogger,
    ) {}

    public async exportFor(encounters: readonly Encounter[]): Promise<EncounterExportResult> {
        const entries = await Promise.all(encounters.map((encounter) => this.buildEntry(encounter)));
        const nbPhrases = entries.reduce((total, entry) => total + entry.spokenPhrases.length, 0);
        const nbStatements = entries.reduce((total, entry) => total + entry.speechTrackStatements.length, 0);
        const filePath = this.getFilePath(encounters);
        await this.write(filePath, {
            format: EncounterExporter.FORMAT,
            exportedAtMs: Date.now(),
            encounters: entries,
        });
        this.logger.debug('[EncounterExporter] export written', { filePath, nbEncounters: entries.length });

        return new EncounterExportResult(filePath, entries.length, nbPhrases, nbStatements);
    }

    private async buildEntry(encounter: Encounter) {
        const encounterId = encounter.getUuid();
        const phrases = await this.spokenPhraseRepository.findByEncounter(encounterId);
        const statements = await this.speechTrackStatementRepository.findByEncounter(encounterId);
        const collated = await this.encounterCollator.collate(encounter);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const speechTurns = transcription?.getSpeechTurns() ?? [];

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
            collation: collated === null ? null : this.serializeCollation(collated),
            witness: this.buildWitness(collated),
            prosody: await this.prosodyExporter.exportSection(encounter, speechTurns),
            summary: await this.buildSummary(encounter),
        };
    }

    /** The clinical summary the LLM pass persisted, null when the step never
     * ran or the model is absent. */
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
            text: summary.getText(),
        };
    }

    /** The collation section: the attributed reference turns enriched with every
     * native track, and the bounded delta the arbitration prompt appends. */
    private serializeCollation(collated: CollatedTranscript) {
        return {
            referenceSourceId: collated.referenceSourceId,
            locale: collated.locale,
            tracks: collated.tracks.map((track) => ({ sourceId: track.sourceId, mode: track.mode })),
            counts: {
                agreed: collated.getCount(TurnAgreement.Agreed),
                divergent: collated.getCount(TurnAgreement.Divergent),
                referenceOnly: collated.getCount(TurnAgreement.ReferenceOnly),
            },
            turns: collated.turns.map((turn) => ({
                id: turn.reference.id,
                startMs: turn.reference.startMs,
                endMs: turn.reference.endMs,
                agreement: turn.getAgreement(),
                speakerLabel: turn.reference.speakerLabel,
                text: turn.reference.text,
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
            deltaText: CollationDeltaFormatter.getText(collated),
        };
    }

    /** The surgical witness section: the doubts a confident native engine raises
     * over the reference, counted and dated. No native track reads as the empty
     * block, never a missing key. */
    private buildWitness(collated: CollatedTranscript | null) {
        const report = collated === null ? new WitnessReport([]) : this.transcriptWitness.getWitness(collated);

        return {
            hasSignals: report.hasSignals(),
            nbMissedSpeech: report.getMissedSpeech().length,
            nbUncertainTurns: report.signals.filter((signal) => signal.cause.kind === WitnessSignalKind.UncertainTurn).length,
            signals: report.signals.map((signal) => ({
                kind: signal.cause.kind,
                reason: signal.cause.reason,
                startTime: signal.startMs,
                endTime: signal.endMs,
                turnId: signal.turnId,
                sourceId: signal.sourceId,
                divergence: signal.divergence,
                confidence: signal.confidence,
            })),
        };
    }

    private getFilePath(encounters: readonly Encounter[]): string {
        const suffix =
            encounters.length === 1 ? encounters[0].getUuid() : `${encounters.length}-encounters-${Date.now()}`;

        return `${Paths.document.uri.replace('file://', '')}exports/encounter-export-${suffix}.json`;
    }

    private async write(filePath: string, payload: object): Promise<void> {
        const file = new File(`file://${filePath}`);
        file.parentDirectory.create({ intermediates: true, idempotent: true });
        await file.write(JSON.stringify(payload, null, 2));
    }
}

Container.register(
    EncounterExporter,
    () =>
        new EncounterExporter(
            Container.get(SpokenPhraseRepository),
            Container.get(SpeechTrackStatementRepository),
            Container.get(EncounterCollator),
            Container.get(TranscriptDoubtFinder),
            Container.get(EncounterRepository),
            Container.get(EncounterProsodyExporter),
            Container.get(AppLogger),
        ),
);
