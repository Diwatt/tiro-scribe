/**
 * EncounterAcousticQualityMeasurer tests: ONE sequential read of the recording
 * feeds both the voice activity accumulator and the RMS chunk levels, and the
 * fused result matches the former two-pass VAD then SNR measurements exactly on
 * a multi-chunk signal.
 */

import { AudioFormat } from '@/Core/AudioFormat';
import { Encounter } from '@/Entity/Encounter';
import { VadProbabilityTrack } from '@/Entity/Value/VadProbabilityTrack';
import {
    EncounterAcousticQualityMeasurer,
    EncounterSignalToNoiseAnalyzer,
    SignalLevelMeasurer,
    VoiceActivityTraceBuilder,
} from '@/Pipeline';
import type { RecordingSampleReader } from '@/Pipeline/Recording/RecordingSampleReader';
import { StepTestVad } from '../../Step/StepTestHarness';

const SPEECH_AMPLITUDE = 0.5;
const NOISE_AMPLITUDE = 0.001;
const DURATION_MS = 25_000;
const CHUNK_MS = 20_000;
const VAD_FRAME_MS = 32;

const samplesOf = (durationMs: number, amplitudeAtMs: (ms: number) => number): Float32Array => {
    const nbSamples = Math.round(AudioFormat.getNbSamples(durationMs));
    const samples = new Float32Array(nbSamples);
    for (let index = 0; index < nbSamples; index++) {
        samples[index] = amplitudeAtMs(AudioFormat.getDurationMs(index));
    }

    return samples;
};

const readerOf = (samples: Float32Array): { reader: RecordingSampleReader; read: jest.Mock } => {
    const read = jest.fn(async (startSample: number, endSample: number) => samples.slice(startSample, endSample));

    return { reader: { read } as unknown as RecordingSampleReader, read };
};

const isSpeechAt = (ms: number): boolean => (ms >= 1_000 && ms <= 2_000) || (ms >= 22_000 && ms <= 23_000);

const probabilitiesOf = (): number[] =>
    Array.from({ length: Math.floor(DURATION_MS / VAD_FRAME_MS) + 1 }, (_, index) =>
        isSpeechAt(index * VAD_FRAME_MS) ? 0.9 : 0.1,
    );

const encounterOf = (totalDuration: number): Encounter =>
    new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration });

describe('EncounterAcousticQualityMeasurer', () => {
    const measurer = (): EncounterAcousticQualityMeasurer =>
        new EncounterAcousticQualityMeasurer(
            new VoiceActivityTraceBuilder(),
            new EncounterSignalToNoiseAnalyzer(new SignalLevelMeasurer()),
        );
    const snrAnalyzer = (): EncounterSignalToNoiseAnalyzer =>
        new EncounterSignalToNoiseAnalyzer(new SignalLevelMeasurer());
    const traceBuilder = (): VoiceActivityTraceBuilder => new VoiceActivityTraceBuilder();

    it('reads the recording once and matches the former two-pass trace and signal-to-noise exactly', async () => {
        const samples = samplesOf(DURATION_MS, (ms) => (isSpeechAt(ms) ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const encounter = encounterOf(DURATION_MS);

        const oldTraceReader = readerOf(samples);
        const oldTrace = await traceBuilder().build(encounter, oldTraceReader.reader, new StepTestVad(probabilitiesOf()).asVad());
        const oldSnrReader = readerOf(samples);
        const oldReading = await snrAnalyzer().analyze(encounter, oldTrace, oldSnrReader.reader);

        const fusedReader = readerOf(samples);
        const fused = await measurer().measure(encounter, fusedReader.reader, new StepTestVad(probabilitiesOf()).asVad());

        expect(fusedReader.read).toHaveBeenCalledTimes(2);
        expect(fused.trace.toJson()).toEqual(oldTrace.toJson());
        expect(fused.signalToNoise).not.toBeNull();
        expect(fused.signalToNoise?.speechLevelDbfs).toBeCloseTo(oldReading?.speechLevelDbfs ?? Number.NaN, 6);
        expect(fused.signalToNoise?.noiseFloorDbfs).toBeCloseTo(oldReading?.noiseFloorDbfs ?? Number.NaN, 6);
        expect(fused.signalToNoise?.signalToNoiseDb).toBeCloseTo(oldReading?.signalToNoiseDb ?? Number.NaN, 6);
    });

    it('reads nothing and returns an empty trace without signal-to-noise for a zero duration', async () => {
        const samples = samplesOf(0, () => NOISE_AMPLITUDE);
        const { reader, read } = readerOf(samples);

        const reading = await measurer().measure(encounterOf(0), reader, new StepTestVad([]).asVad());

        expect(read).not.toHaveBeenCalled();
        expect(reading.trace.toJson()).toEqual([]);
        expect(reading.signalToNoise).toBeNull();
    });

    it('returns a null reading when the vad finds no voiced run while still streaming the chunks', async () => {
        const samples = samplesOf(DURATION_MS, () => NOISE_AMPLITUDE);
        const vad = new StepTestVad(probabilitiesOf().map(() => 0.1));
        const { reader, read } = readerOf(samples);

        const reading = await measurer().measure(encounterOf(DURATION_MS), reader, vad.asVad());

        expect(read).toHaveBeenCalledTimes(Math.ceil(DURATION_MS / CHUNK_MS));
        expect(reading.trace.toJson()).toEqual([]);
        expect(reading.signalToNoise).toBeNull();
    });

    it('replays a persisted probability track with the same trace and signal-to-noise as the vad run, without calling the model', async () => {
        const samples = samplesOf(DURATION_MS, (ms) => (isSpeechAt(ms) ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const probabilities = Float32Array.from(probabilitiesOf());
        const encounter = encounterOf(DURATION_MS);
        const sileroReader = readerOf(samples);
        const silero = await measurer().measure(
            encounter,
            sileroReader.reader,
            new StepTestVad(Array.from(probabilities)).asVad(),
        );

        const trackReader = readerOf(samples);
        const trackVad = new StepTestVad(Array.from(probabilities));
        const replayed = await measurer().measure(
            encounter,
            trackReader.reader,
            trackVad.asVad(),
            new VadProbabilityTrack(probabilities),
        );

        expect(trackVad.run).not.toHaveBeenCalled();
        expect(trackVad.reset).not.toHaveBeenCalled();
        expect(replayed.trace.toJson()).toEqual(silero.trace.toJson());
        expect(replayed.signalToNoise?.signalToNoiseDb).toBeCloseTo(silero.signalToNoise?.signalToNoiseDb ?? Number.NaN, 6);
        expect(replayed.signalToNoise?.speechLevelDbfs).toBeCloseTo(silero.signalToNoise?.speechLevelDbfs ?? Number.NaN, 6);
        expect(replayed.signalToNoise?.noiseFloorDbfs).toBeCloseTo(silero.signalToNoise?.noiseFloorDbfs ?? Number.NaN, 6);
        expect(trackReader.read).toHaveBeenCalledTimes(sileroReader.read.mock.calls.length);
    });

    it('falls back to the Silero run when no persisted track is available', async () => {
        const samples = samplesOf(DURATION_MS, (ms) => (isSpeechAt(ms) ? SPEECH_AMPLITUDE : NOISE_AMPLITUDE));
        const vad = new StepTestVad(probabilitiesOf());
        const { reader } = readerOf(samples);

        const reading = await measurer().measure(encounterOf(DURATION_MS), reader, vad.asVad(), null);

        expect(vad.reset).toHaveBeenCalledTimes(1);
        expect(vad.run).toHaveBeenCalledTimes(Math.floor(AudioFormat.getNbSamples(DURATION_MS) / 512));
        expect(reading.trace.toJson().length).toBeGreaterThan(0);
    });
});
