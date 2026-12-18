import { Container } from '@/Core/Container';
import type { Encounter } from '@/Entity/Encounter';
import { Statistics } from '@/Math';
import type { RecordingSampleReader } from '../../Recording/RecordingSampleReader';
import { SignalLevelMeasurer } from '../SpeechTurn/SignalLevelMeasurer';
import { AudioChunkLayout } from '../Value/AudioChunkLayout';
import { AudioFrameGrid } from '../Value/AudioFrameGrid';
import { EncounterSignalMeasurement } from './Value/EncounterSignalMeasurement';
import { EncounterSignalToNoiseReading } from './Value/EncounterSignalToNoiseReading';
import type { VoiceActivityTrace } from './Value/VoiceActivityTrace';
import type { VoicedInterval } from './Value/VoicedInterval';

/** Role of one analysis frame against the encounter voice activity trace. */
enum EncounterFrameRole {
    NearSpeech = 'near-speech',
    Silence = 'silence',
    Speech = 'speech',
}

/**
 * EncounterSignalToNoiseAnalyzer - streams the recording in 20 s chunks,
 * classifies every 25 ms RMS frame against the voice activity trace and reads
 * median speech minus the p10 silence floor, breaths kept out by the low
 * percentile. No voiced speech or under 50 valid silence frames reads null.
 */
export class EncounterSignalToNoiseAnalyzer {
    public static readonly CHUNK_MS = 20_000;
    public static readonly FRAME_MS = 25;
    public static readonly HOP_MS = 10;
    public static readonly SPEECH_MARGIN_MS = 200;
    public static readonly DIGITAL_SILENCE_DBFS = -119;
    public static readonly MIN_SILENCE_FRAMES = 50;
    public static readonly SILENCE_FLOOR_PERCENTILE = 10;

    public constructor(private readonly signalLevelMeasurer: SignalLevelMeasurer) {}

    public async analyze(
        encounter: Encounter,
        trace: VoiceActivityTrace,
        reader: RecordingSampleReader,
    ): Promise<EncounterSignalToNoiseReading | null> {
        const durationMs = encounter.getTotalDuration();
        if (durationMs <= 0 || trace.intervals.length === 0) {
            return null;
        }
        const measurement = await this.measureEncounter(encounter, trace, reader);

        return this.calculateSignalToNoise(measurement);
    }

    private calculateSignalToNoise(measurement: EncounterSignalMeasurement): EncounterSignalToNoiseReading | null {
        if (
            measurement.speechLevelsDbfs.length === 0 ||
            measurement.noiseLevelsDbfs.length < EncounterSignalToNoiseAnalyzer.MIN_SILENCE_FRAMES
        ) {
            return null;
        }

        return new EncounterSignalToNoiseReading(
            Statistics.getMedianOf(measurement.speechLevelsDbfs),
            Statistics.getPercentileOf(
                measurement.noiseLevelsDbfs,
                EncounterSignalToNoiseAnalyzer.SILENCE_FLOOR_PERCENTILE,
            ),
        );
    }

    private classifyFrame(centerMs: number, trace: VoiceActivityTrace): EncounterFrameRole {
        const marginMs = EncounterSignalToNoiseAnalyzer.SPEECH_MARGIN_MS;
        const interval = this.findFirstIntervalEndingAtOrAfter(trace.intervals, centerMs - marginMs);
        if (interval === null) {
            return EncounterFrameRole.Silence;
        }
        if (centerMs >= interval.startMs && centerMs <= interval.endMs) {
            return EncounterFrameRole.Speech;
        }
        if (centerMs >= interval.startMs - marginMs && centerMs <= interval.endMs + marginMs) {
            return EncounterFrameRole.NearSpeech;
        }

        return EncounterFrameRole.Silence;
    }

    private findFirstIntervalEndingAtOrAfter(
        intervals: readonly VoicedInterval[],
        thresholdMs: number,
    ): VoicedInterval | null {
        let low = 0;
        let high = intervals.length - 1;
        let candidate: VoicedInterval | null = null;
        while (low <= high) {
            const middle = Math.floor((low + high) / 2);
            const interval = intervals[middle] as VoicedInterval;
            if (interval.endMs < thresholdMs) {
                low = middle + 1;
                continue;
            }
            candidate = interval;
            high = middle - 1;
        }

        return candidate;
    }

    private measureChunkLevels(
        samples: Float32Array,
        chunkStartMs: number,
        trace: VoiceActivityTrace,
    ): EncounterSignalMeasurement {
        const frameGrid = AudioFrameGrid.fromDurations(
            EncounterSignalToNoiseAnalyzer.FRAME_MS,
            EncounterSignalToNoiseAnalyzer.HOP_MS,
        );
        const levelsDbfs = this.signalLevelMeasurer.getLevelsDbfs(samples, frameGrid);
        const speechLevelsDbfs: number[] = [];
        const noiseLevelsDbfs: number[] = [];
        for (let index = 0; index < levelsDbfs.length; index++) {
            const centerMs = chunkStartMs + frameGrid.getFrameCenterMsOf(index);
            const level = levelsDbfs[index] as number;
            const role = this.classifyFrame(centerMs, trace);
            if (role === EncounterFrameRole.Speech) {
                speechLevelsDbfs.push(level);
                continue;
            }
            if (role === EncounterFrameRole.Silence && level > EncounterSignalToNoiseAnalyzer.DIGITAL_SILENCE_DBFS) {
                noiseLevelsDbfs.push(level);
            }
        }

        return new EncounterSignalMeasurement(speechLevelsDbfs, noiseLevelsDbfs);
    }

    private async measureEncounter(
        encounter: Encounter,
        trace: VoiceActivityTrace,
        reader: RecordingSampleReader,
    ): Promise<EncounterSignalMeasurement> {
        const chunkLayout = AudioChunkLayout.fromDurations(
            encounter.getTotalDuration(),
            EncounterSignalToNoiseAnalyzer.CHUNK_MS,
        );
        const speechLevelsDbfs: number[] = [];
        const noiseLevelsDbfs: number[] = [];
        for (let index = 0; index < chunkLayout.getNbChunks(); index++) {
            const samples = await reader.read(
                chunkLayout.getChunkStartSampleOf(index),
                chunkLayout.getChunkEndSampleOf(index),
            );
            const chunkMeasurement = this.measureChunkLevels(samples, chunkLayout.getChunkStartMsOf(index), trace);
            speechLevelsDbfs.push(...chunkMeasurement.speechLevelsDbfs);
            noiseLevelsDbfs.push(...chunkMeasurement.noiseLevelsDbfs);
        }

        return new EncounterSignalMeasurement(speechLevelsDbfs, noiseLevelsDbfs);
    }
}

Container.register(
    EncounterSignalToNoiseAnalyzer,
    () => new EncounterSignalToNoiseAnalyzer(Container.get(SignalLevelMeasurer)),
);
