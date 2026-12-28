/**
 * EncounterSignalToNoiseAnalyzer tests: the recording is streamed in chunks,
 * speech frames inside the voice activity trace runs are compared with the
 * out-of-speech floor, digital silence never enters the floor, fewer than 50
 * valid floor frames read null and an encounter without trace or duration is
 * never read.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { Encounter } from '@/Entity/Encounter';
import {
    AudioFrameGrid,
    EncounterChunkLevels,
    EncounterSignalToNoiseAnalyzer,
    SignalLevelMeasurer,
    VoiceActivityTrace,
    VoicedInterval,
} from '@/Pipeline';
import type { RecordingSampleReader } from '@/Pipeline/Recording/RecordingSampleReader';

const SPEECH_AMPLITUDE = 0.5;
const NOISE_AMPLITUDE = 0.001;

const samplesOf = (durationMs: number, amplitudeAtMs: (ms: number) => number): Float32Array => {
    const nbSamples = Math.round(AudioFormat.getNbSamplesOf(durationMs));
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = amplitudeAtMs(AudioFormat.getDurationMsOf(index));
    }

    return samples;
};

const readerOf = (samples: Float32Array): { reader: RecordingSampleReader; read: jest.Mock } => {
    const read = jest.fn(async (startSample: number, endSample: number) => samples.slice(startSample, endSample));

    return { reader: { read } as unknown as RecordingSampleReader, read };
};

const traceOf = (...intervals: readonly [number, number][]): VoiceActivityTrace =>
    new VoiceActivityTrace(intervals.map(([startMs, endMs]) => new VoicedInterval(startMs, endMs)));

const encounterOf = (totalDuration: number): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration });

describe('EncounterSignalToNoiseAnalyzer', () => {
    const analyzer = (): EncounterSignalToNoiseAnalyzer =>
        new EncounterSignalToNoiseAnalyzer(new SignalLevelMeasurer());

    it('streams the recording in chunks and measures speech over the silence floor', async () => {
        const samples = samplesOf(25_000, (ms) => (ms >= 1_000 && ms <= 2_000 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const { reader, read } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(25_000), traceOf([1_000, 2_000]), reader);

        expect(read).toHaveBeenCalledTimes(2);
        expect(reading).not.toBeNull();
        expect(reading?.speechLevelDbfs).toBeCloseTo(20 * Math.log10(SPEECH_AMPLITUDE), 1);
        expect(reading?.noiseFloorDbfs).toBeCloseTo(20 * Math.log10(NOISE_AMPLITUDE), 1);
        expect(reading?.signalToNoiseDb).toBeCloseTo(
            20 * Math.log10(SPEECH_AMPLITUDE) - 20 * Math.log10(NOISE_AMPLITUDE),
            1,
        );
    });

    it('reads the floor at p10 so breaths in the pause tails stay out of it', async () => {
        const breathAmplitude = 0.05;
        const samples = samplesOf(6_000, (ms) => {
            if (ms >= 1_000 && ms <= 2_000) {
                return SPEECH_AMPLITUDE;
            }
            if (ms >= 3_000 && ms <= 3_700) {
                return breathAmplitude;
            }

            return NOISE_AMPLITUDE;
        });
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(6_000), traceOf([1_000, 2_000]), reader);

        expect(reading).not.toBeNull();
        expect(reading?.noiseFloorDbfs).toBeCloseTo(20 * Math.log10(NOISE_AMPLITUDE), 1);
        expect(reading?.signalToNoiseDb).toBeCloseTo(
            20 * Math.log10(SPEECH_AMPLITUDE) - 20 * Math.log10(NOISE_AMPLITUDE),
            1,
        );
    });

    it('excludes digital silence from the floor and reads null without valid floor frames', async () => {
        const samples = samplesOf(6_000, (ms) => (ms >= 1_000 && ms <= 2_000 ? SPEECH_AMPLITUDE : 0));
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(6_000), traceOf([1_000, 2_000]), reader);

        expect(reading).toBeNull();
    });

    it('reads null below 50 valid silence frames', async () => {
        const samples = samplesOf(1_500, (ms) => (ms >= 500 && ms <= 1_300 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(1_500), traceOf([500, 1_300]), reader);

        expect(reading).toBeNull();
    });

    it('reads null when no frame falls inside a voiced run', async () => {
        const samples = samplesOf(4_000, () => NOISE_AMPLITUDE);
        const { reader } = readerOf(samples);

        const reading = await analyzer().analyze(encounterOf(4_000), traceOf([10_000, 11_000]), reader);

        expect(reading).toBeNull();
    });

    it('reads nothing without a trace or declared duration', async () => {
        const samples = samplesOf(1_000, () => NOISE_AMPLITUDE);
        const { reader, read } = readerOf(samples);

        const withoutIntervals = await analyzer().analyze(encounterOf(1_000), traceOf(), reader);
        const withoutDuration = await analyzer().analyze(encounterOf(0), traceOf([0, 500]), reader);

        expect(read).not.toHaveBeenCalled();
        expect(withoutIntervals).toBeNull();
        expect(withoutDuration).toBeNull();
    });

    it('measures the RMS levels of one chunk on the 25 ms / 10 ms grid anchored at its start', () => {
        const samples = samplesOf(1_000, () => NOISE_AMPLITUDE);
        const frameGrid = AudioFrameGrid.fromDurations(
            EncounterSignalToNoiseAnalyzer.FRAME_MS,
            EncounterSignalToNoiseAnalyzer.HOP_MS,
        );

        const chunk = analyzer().measureChunk(samples, 20_000);

        expect(chunk.chunkStartMs).toBe(20_000);
        expect(chunk.levelsDbfs).toHaveLength(frameGrid.getFrameCountIn(samples.length));
        expect(chunk.levelsDbfs[0]).toBeCloseTo(20 * Math.log10(NOISE_AMPLITUDE), 5);
    });

    it('reads the reading from precomputed chunk levels exactly like a streamed chunk', () => {
        const samples = samplesOf(6_000, (ms) => (ms >= 1_000 && ms <= 2_000 ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const trace = traceOf([1_000, 2_000]);
        const chunk = analyzer().measureChunk(samples, 0);
        const noSamples = new EncounterChunkLevels(0, []);

        const reading = analyzer().readFromChunkLevels(trace, [chunk]);

        expect(reading?.speechLevelDbfs).toBeCloseTo(20 * Math.log10(SPEECH_AMPLITUDE), 1);
        expect(reading?.noiseFloorDbfs).toBeCloseTo(20 * Math.log10(NOISE_AMPLITUDE), 1);
        expect(analyzer().readFromChunkLevels(traceOf(), [chunk])).toBeNull();
        expect(analyzer().readFromChunkLevels(trace, [noSamples])).toBeNull();
    });
});
