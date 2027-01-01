import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import type { EncounterAcousticQuality } from '@/Entity/EncounterAcousticQuality';
import type { SpeechTurn } from '@/Entity/SpeechTurn';
import type { TurnProsodyRecord } from '@/Entity/TurnProsodyRecord';
import { ErrorMessage } from '@/Exception';
import {
    EncounterProsodyMeasurer,
    ProsodyMeasureKind,
    VoiceActivityTrace,
    type EncounterProsodyMeasurement,
} from '@/Pipeline';
import { EncounterAcousticQualityRepository } from '@/Repository/EncounterAcousticQualityRepository';
import { TurnProsodyRecordRepository } from '@/Repository/TurnProsodyRecordRepository';
import { SpeakerProsodySummary } from './Value/SpeakerProsodySummary';

/**
 * The prosody section of an encounter export: the per-turn measures, the aggregated
 * encounter measures and the per-speaker summaries the Voice tab reads, without any text.
 * No measure reads as the empty block, never a missing key.
 */
export class EncounterProsodyExporter {
    public constructor(
        private readonly turnProsodyRecordRepository: TurnProsodyRecordRepository,
        private readonly acousticQualityRepository: EncounterAcousticQualityRepository,
        private readonly prosodyMeasurer: EncounterProsodyMeasurer,
        private readonly logger: AppLogger,
    ) {}

    public async exportSection(encounter: Encounter, speechTurns: readonly SpeechTurn[]) {
        const encounterId = encounter.getUuid();
        const rows = await this.turnProsodyRecordRepository.findByEncounter(encounterId);
        const acousticQuality = await this.acousticQualityRepository.findByEncounter(encounterId);
        const measurement = this.readMeasurement(encounter, rows, speechTurns, acousticQuality);

        return this.buildSection(rows, acousticQuality, measurement);
    }

    /** The aggregated reading of the encounter, computed on the fly from the
     * persisted rows, turns and trace. A reading failure never breaks the
     * export: it reads as no measurement (empty measures) instead. */
    private readMeasurement(
        encounter: Encounter,
        rows: readonly TurnProsodyRecord[],
        speechTurns: readonly SpeechTurn[],
        acousticQuality: EncounterAcousticQuality | null,
    ): EncounterProsodyMeasurement | null {
        try {
            const trace = VoiceActivityTrace.fromJson(acousticQuality?.getVoiceActivityIntervals() ?? null);

            return this.prosodyMeasurer.read(encounter, rows, speechTurns, trace);
        } catch (error) {
            this.logger.warn('[EncounterProsodyExporter] prosody reading failed, measures left empty', {
                message: ErrorMessage.describe(error),
            });

            return null;
        }
    }

    private buildSection(
        rows: readonly TurnProsodyRecord[],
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
                value: EncounterProsodyExporter.finiteOrNull(rejected.value),
                durationMs: rejected.durationMs,
            })),
            nbExcludedTurns: measurement?.turnCoverage.nbExcludedTurns ?? 0,
            bySpeaker: this.groupBySpeaker(rows),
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
        const getMeasureValue = (kind: ProsodyMeasureKind): number | null =>
            EncounterProsodyExporter.finiteOrNull(measurement?.getValue(kind) ?? null);
        const responseDelay = measurement?.aggregate.responseDelay ?? null;

        return {
            medianPitch: getMeasureValue(ProsodyMeasureKind.MedianPitch),
            pitchVariability: getMeasureValue(ProsodyMeasureKind.PitchVariability),
            pitchRangeSemitones: getMeasureValue(ProsodyMeasureKind.PitchRangeSemitones),
            intensityVariability: getMeasureValue(ProsodyMeasureKind.IntensityVariability),
            relativeIntensity: getMeasureValue(ProsodyMeasureKind.RelativeIntensity),
            articulationRate: getMeasureValue(ProsodyMeasureKind.ArticulationRate),
            pauseRatio: getMeasureValue(ProsodyMeasureKind.PauseRatio),
            medianPauseDuration: getMeasureValue(ProsodyMeasureKind.MedianPauseDuration),
            longPauses: getMeasureValue(ProsodyMeasureKind.LongPauses),
            turnLength: getMeasureValue(ProsodyMeasureKind.TurnLength),
            talkTime: getMeasureValue(ProsodyMeasureKind.TalkTime),
            responseDelay: getMeasureValue(ProsodyMeasureKind.ResponseDelay),
            responseDelayP90: responseDelay === null ? null : EncounterProsodyExporter.finiteOrNull(responseDelay.p90Ms / 1000),
            responseDelayNbSamples: responseDelay?.nbSamples ?? null,
        };
    }

    private groupBySpeaker(rows: readonly TurnProsodyRecord[]): Record<string, SpeakerProsodySummary> {
        const rowsBySpeaker = new Map<string, TurnProsodyRecord[]>();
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

    private static finiteOrNull(value: number | null): number | null {
        return value !== null && Number.isFinite(value) ? value : null;
    }
}

Container.register(
    EncounterProsodyExporter,
    () =>
        new EncounterProsodyExporter(
            Container.get(TurnProsodyRecordRepository),
            Container.get(EncounterAcousticQualityRepository),
            Container.get(EncounterProsodyMeasurer),
            Container.get(AppLogger),
        ),
);
