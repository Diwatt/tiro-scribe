/**
 * RecordingCutter Tests - the shared pull path: encrypted chunks become
 * CutPhrase runs at the cutter boundaries.
 *
 * Z - Zero: silent stream yields nothing
 * O - One: a voiced run yields exactly one input with the v3 bounds
 * M - Many: timings are tracked and the final tail input is flushed
 * B - Boundaries: reader closed even when the consumer stops early
 * E - Exceptions: VAD failures propagate out of the iteration
 */

import { SecureRecorder } from 'secure-recorder';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';
import type { AppLogger } from '@/Core/AppLogger';
import type { CutPhrase } from '../../../src/Pipeline/Cut/Value/CutPhrase';
import type { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { PipelinePhase, PipelineStopwatch } from '../../../src/Pipeline/Value/PipelineStopwatch';
import { RecordingCutter } from '../../../src/Pipeline/Cut/RecordingCutter';
import { VadProbabilityTrack } from '../../../src/Entity/Value/VadProbabilityTrack';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SEGMENT_MS = 32;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const CUTTER_POLICY = AudioCutterPolicy.createForAsr(30000);

type FrameSpec = { amplitude: number; probability: number };

class FakeReader {
    public readonly close = jest.fn().mockResolvedValue(undefined);

    public constructor(private readonly chunks: Uint8Array[]) {}

    public async *[Symbol.asyncIterator](): AsyncGenerator<DecryptedChunk> {
        let data = this.chunks.shift();
        while (data !== undefined) {
            yield { data, isLast: this.chunks.length === 0 };

            data = this.chunks.shift();
        }
    }
}

const makeChunk = (spec: FrameSpec, nbFrames: number): Uint8Array => {
    const samples = new Int16Array(nbFrames * WINDOW_SAMPLES);
    samples.fill(spec.amplitude);

    return new Uint8Array(samples.buffer);
};

const makeVad = (probabilities: number[]): { getConfig: () => { windowSamples: number; sampleRateHz: number }; reset: jest.Mock; run: jest.Mock } => ({
    getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ }),
    reset: jest.fn(),
    run: jest.fn(async () => (probabilities.length > 0 ? (probabilities.shift() as number) : SILENT_PROBABILITY)),
});

const makeSource = (
    reader: FakeReader,
    probabilities: number[],
): { source: RecordingCutter; vad: ReturnType<typeof makeVad> } => {
    const vad = makeVad(probabilities);
    const source = new RecordingCutter(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);
    jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);

    return { source, vad };
};

const collect = async (source: RecordingCutter, stopAfter?: number): Promise<CutPhrase[]> => {
    const inputs: CutPhrase[] = [];
    for await (const input of source.cutAll('/fixtures/session.dat', new PipelineStopwatch())) {
        inputs.push(input);
        if (stopAfter !== undefined && inputs.length >= stopAfter) {
            break;
        }
    }

    return inputs;
};

describe('RecordingCutter', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should yield nothing on a silent stream and always close the reader', async () => {
        const reader = new FakeReader([makeChunk({ amplitude: 0, probability: SILENT_PROBABILITY }, 50)]);
        const { source, vad } = makeSource(reader, []);

        const inputs = await collect(source);

        expect(inputs).toEqual([]);
        expect(vad.reset).toHaveBeenCalledTimes(1);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should yield one input with pre-roll bounds for a voiced run', async () => {
        const reader = new FakeReader([
            makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 20),
            makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 100),
            makeChunk({ amplitude: 0, probability: SILENT_PROBABILITY }, 3),
        ]);
        const probabilities = [...new Array(20).fill(SILENT_PROBABILITY), ...new Array(100).fill(VOICED_PROBABILITY)];
        const { source } = makeSource(reader, probabilities);

        const inputs = await collect(source);

        expect(inputs).toHaveLength(1);
        expect(inputs[0].getSegments()).toHaveLength(1);
        expect(inputs[0].getSamples().length).toBe(109 * WINDOW_SAMPLES);
        expect(inputs[0].startMs).toBe(14 * SEGMENT_MS);
        expect(inputs[0].endMs).toBe(123 * SEGMENT_MS);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should flush the tail input at end of stream and track every timing phase', async () => {
        const reader = new FakeReader([makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 100)]);
        const probabilities = new Array(100).fill(VOICED_PROBABILITY);
        const { source } = makeSource(reader, probabilities);
        const timings = new PipelineStopwatch();

        const inputs: CutPhrase[] = [];
        for await (const input of source.cutAll('/fixtures/timed.dat', timings)) {
            inputs.push(input);
        }

        expect(inputs).toHaveLength(1);
        expect(timings.getMs(PipelinePhase.Convert)).toBeGreaterThanOrEqual(0);
        expect(timings.getMs(PipelinePhase.Vad)).toBeGreaterThanOrEqual(0);
        expect(timings.getMs(PipelinePhase.Cut)).toBeGreaterThanOrEqual(0);
        expect(timings.getMs(PipelinePhase.Decrypt)).toBeGreaterThanOrEqual(0);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should close the reader when the consumer stops early', async () => {
        const reader = new FakeReader([
            makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 20),
            makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 100),
            makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 200),
        ]);
        const probabilities = [...new Array(320).fill(VOICED_PROBABILITY)];
        const { source } = makeSource(reader, probabilities);

        const inputs = await collect(source, 1);

        expect(inputs).toHaveLength(1);
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should let VAD failures propagate and close the reader', async () => {
        const reader = new FakeReader([makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 1)]);
        const { source, vad } = makeSource(reader, []);
        vad.run.mockRejectedValueOnce(new Error('VAD bundle failure'));

        await expect(collect(source)).rejects.toThrow('VAD bundle failure');
        expect(reader.close).toHaveBeenCalledTimes(1);
    });

    it('should cut the same phrases from a persisted track without running the VAD', async () => {
        const probabilities = [
            ...new Array(20).fill(SILENT_PROBABILITY),
            ...new Array(100).fill(VOICED_PROBABILITY),
            ...new Array(3).fill(SILENT_PROBABILITY),
        ];
        const buildReader = (): FakeReader =>
            new FakeReader([makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 123)]);
        const { source: referenceSource } = makeSource(buildReader(), [...probabilities]);
        const reference = await collect(referenceSource);
        const track = new VadProbabilityTrack(Float32Array.from(probabilities));
        const reader = buildReader();
        const vad = makeVad([]);
        const source = new RecordingCutter(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY, track);
        jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);

        const inputs = await collect(source);

        expect(vad.run).not.toHaveBeenCalled();
        expect(vad.reset).not.toHaveBeenCalled();
        expect(inputs.map((input) => [input.startMs, input.endMs, input.voicedMs])).toEqual(
            reference.map((input) => [input.startMs, input.endMs, input.voicedMs]),
        );
    });

    it('should fail explicitly when the persisted track ends before the stream', async () => {
        const reader = new FakeReader([makeChunk({ amplitude: 1000, probability: VOICED_PROBABILITY }, 10)]);
        const track = new VadProbabilityTrack(Float32Array.from([SILENT_PROBABILITY]));
        const vad = makeVad([]);
        const source = new RecordingCutter(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY, track);
        jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);

        await expect(collect(source)).rejects.toThrow('cannot read frame 1');
        expect(reader.close).toHaveBeenCalledTimes(1);
    });
});
