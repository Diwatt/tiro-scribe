import { File, Paths } from 'expo-file-system';
import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyMetrics } from '@/Entity/TurnProsodyMetrics';
import { ErrorMessage } from '@/Exception';
import type { CollatedTranscript, EncounterProsodyMeasurement } from '@/Pipeline';
import {
    CollationDeltaFormatter,
    EncounterCollator,
    EncounterProsodyReader,
    ProsodyMeasureKind,
    TranscriptWitness,
    TurnAgreement,
    VoiceActivityTrace,
    WitnessReport,
    WitnessSignalKind,
} from '@/Pipeline';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { EncounterRepository } from '@/Repository/EncounterRepository';
import { SpeechTrackStatementRepository } from '@/Repository/SpeechTrackStatementRepository';
import { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import { TurnProsodyMetricsRepository } from '@/Repository/TurnProsodyMetricsRepository';
import { EncounterExportResult } from './Value/EncounterExportResult';
import { SpeakerProsodySummary } from './Value/SpeakerProsodySummary';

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
        private readonly transcriptWitness: TranscriptWitness,
        private readonly encounterRepository: EncounterRepository,
        private readonly turnProsodyMetricsRepository: TurnProsodyMetricsRepository,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        private readonly prosodyReader: EncounterProsodyReader,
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
        const collated = await this.encounterCollator.collate(encounter);
        const prosodyRows = await this.turnProsodyMetricsRepository.findByEncounter(encounterId);
        const acousticQuality = await this.acousticQualityRepository.findByEncounter(encounterId);
        const transcription = await this.encounterRepository.findTranscription(encounter);
        const speechTurns = transcription?.getSpeechTurns() ?? [];
        const prosodyMeasurement = this.readProsodyMeasurement(encounter, prosodyRows, speechTurns, acousticQuality);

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
            prosody: this.buildProsody(prosodyRows, acousticQuality, prosodyMeasurement),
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

    /** The surgical witness section: the doubts a confident native engine raises
     * over the reference, counted and dated. No native track reads as the empty
     * block, never a missing key. */
    private buildWitness(collated: CollatedTranscript | null) {
        const report = collated === null ? new WitnessReport([]) : this.transcriptWitness.getWitnessOf(collated);

        return {
            hasSignals: report.hasSignals(),
            nbMissedSpeech: report.getMissedSpeech().length,
            nbUncertainTurns: report.signals.filter((signal) => signal.kind === WitnessSignalKind.UncertainTurn).length,
            signals: report.signals.map((signal) => ({
                kind: signal.kind,
                reason: signal.reason,
                startTime: signal.startMs,
                endTime: signal.endMs,
                turnId: signal.turnId,
                sourceId: signal.sourceId,
                divergence: signal.divergence,
                confidence: signal.confidence,
            })),
        };
    }

    /** The aggregated reading of the encounter, computed on the fly from the
     * persisted rows, turns and trace. A reading failure never breaks the
     * export: it reads as no measurement (empty measures) instead. */
    private readProsodyMeasurement(
        encounter: Encounter,
        rows: readonly TurnProsodyMetrics[],
        speechTurns: readonly SpeechTurn[],
        acousticQuality: EncounterAcousticQuality | null,
    ): EncounterProsodyMeasurement | null {
        try {
            const trace = VoiceActivityTrace.fromJson(acousticQuality?.getVoiceActivityIntervals() ?? null);

            return this.prosodyReader.read(encounter, rows, speechTurns, trace);
        } catch (error) {
            this.logger.warn('[EncounterExport] prosody reading failed, measures left empty', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    /** The prosody section: the per-turn measures and the per-speaker aggregates
     * the Voice tab reads, without any text. No measure reads as the empty
     * block, never a missing key. */
    private buildProsody(
        rows: readonly TurnProsodyMetrics[],
        acousticQuality: EncounterAcousticQuality | null,
        measurement: EncounterProsodyMeasurement | null,
    ) {
        const modelRow = rows.find((row) => row.getModelName() !== '' || row.getModelVersion() !== '') ?? null;
        const dspRow = rows.find((row) => row.getDspVersion() !== '') ?? null;

        return {
            nbMeasuredTurns: rows.length,
            modelName: modelRow?.getModelName() ?? null,
            modelVersion: modelRow?.getModelVersion() ?? null,
            dspVersion: dspRow?.getDspVersion() ?? null,
            quality: {
                signalToNoiseDb: acousticQuality?.getSignalToNoiseDb() ?? null,
                speechLevelDbfs: acousticQuality?.getSpeechLevelDbfs() ?? null,
                noiseFloorDbfs: acousticQuality?.getNoiseFloorDbfs() ?? null,
                deviceModel: acousticQuality === null ? null : acousticQuality.getDeviceModel(),
                nbVoiceActivityIntervals: acousticQuality?.getVoiceActivityIntervals()?.length ?? 0,
            },
            measures: this.buildMeasures(measurement),
            rejectedMeasures: (measurement?.rejected ?? []).map((rejected) => ({
                kind: rejected.kind,
                value: EncounterExport.finiteOrNull(rejected.value),
                durationMs: rejected.durationMs,
            })),
            nbExcludedTurns: measurement?.nbExcludedTurns ?? 0,
            bySpeaker: this.groupProsodyBySpeaker(rows),
            turns: rows.map((row) => ({
                turnId: row.getTurnId(),
                segmentIndex: row.getSegmentIndex(),
                speakerLabel: row.getSpeakerLabel(),
                startTime: row.getStartTime(),
                endTime: row.getEndTime(),
                nbFrames: row.getNbFrames(),
                voicedRatio: row.getVoicedRatio(),
                medianPitchHz: row.getMedianPitchHz(),
                pitchDispersionSemitones: row.getPitchDispersionSemitones(),
                averageIntensityDbfs: row.getAverageIntensityDbfs(),
                intensityDispersionDb: row.getIntensityDispersionDb(),
                speakingRateWordsPerMinute: row.getSpeakingRateWordsPerMinute(),
                nbSyllables: row.getNbSyllables(),
                hasPitchHistogram: (row.getPitchHistogram()?.length ?? 0) > 0,
            })),
        };
    }

    /** The aggregated encounter measures as the reading computes them (never
     * persisted): absent or non-finite values read as null, never NaN. */
    private buildMeasures(measurement: EncounterProsodyMeasurement | null) {
        const getMeasureValueOf = (kind: ProsodyMeasureKind): number | null =>
            EncounterExport.finiteOrNull(measurement?.getValueOf(kind) ?? null);
        const responseDelay = measurement?.responseDelay ?? null;

        return {
            medianPitch: getMeasureValueOf(ProsodyMeasureKind.MedianPitch),
            pitchVariability: getMeasureValueOf(ProsodyMeasureKind.PitchVariability),
            pitchRangeSemitones: getMeasureValueOf(ProsodyMeasureKind.PitchRangeSemitones),
            intensityVariability: getMeasureValueOf(ProsodyMeasureKind.IntensityVariability),
            relativeIntensity: getMeasureValueOf(ProsodyMeasureKind.RelativeIntensity),
            articulationRate: getMeasureValueOf(ProsodyMeasureKind.ArticulationRate),
            pauseRatio: getMeasureValueOf(ProsodyMeasureKind.PauseRatio),
            medianPauseDuration: getMeasureValueOf(ProsodyMeasureKind.MedianPauseDuration),
            longPauses: getMeasureValueOf(ProsodyMeasureKind.LongPauses),
            turnLength: getMeasureValueOf(ProsodyMeasureKind.TurnLength),
            talkTime: getMeasureValueOf(ProsodyMeasureKind.TalkTime),
            responseDelay: getMeasureValueOf(ProsodyMeasureKind.ResponseDelay),
            responseDelayP90: responseDelay === null ? null : EncounterExport.finiteOrNull(responseDelay.p90Ms / 1000),
            responseDelayNbSamples: responseDelay?.nbSamples ?? null,
        };
    }

    private static finiteOrNull(value: number | null): number | null {
        return value !== null && Number.isFinite(value) ? value : null;
    }

    private groupProsodyBySpeaker(rows: readonly TurnProsodyMetrics[]): Record<string, SpeakerProsodySummary> {
        const rowsBySpeaker = new Map<string, TurnProsodyMetrics[]>();
        for (const row of rows) {
            const speakerRows = rowsBySpeaker.get(row.getSpeakerLabel()) ?? [];
            speakerRows.push(row);
            rowsBySpeaker.set(row.getSpeakerLabel(), speakerRows);
        }
        const bySpeaker: Record<string, SpeakerProsodySummary> = {};
        for (const [speakerLabel, speakerRows] of rowsBySpeaker) {
            bySpeaker[speakerLabel] = SpeakerProsodySummary.of(speakerRows);
        }

        return bySpeaker;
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
    EncounterExport,
    () =>
        new EncounterExport(
            Container.get(SpokenPhraseRepository),
            Container.get(SpeechTrackStatementRepository),
            Container.get(EncounterCollator),
            Container.get(TranscriptWitness),
            Container.get(EncounterRepository),
            Container.get(TurnProsodyMetricsRepository),
            Container.get(EncounterAcousticQualityRepository),
            Container.get(EncounterProsodyReader),
            Container.get(AppLogger),
        ),
);
