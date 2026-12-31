/**
 * VoiceActivityTraceBuilder tests: the raw PCM is streamed through the Silero
 * fake in fixed 512-sample windows, the hysteresis opens at >= 0.5, keeps the
 * run open until < 0.35 and reports voiced intervals on the 32 ms grid; a zero
 * duration encounter reads no audio.
 */

import { Encounter } from '@/Entity/Encounter';
import { VadProbabilityTrack } from '@/Entity/Value/VadProbabilityTrack';
import type { Vad } from '@/InferenceModel/Vad';
import { VoiceActivityTraceBuilder } from '@/Pipeline';
import type { RecordingSampleReader } from '@/Pipeline/Recording/RecordingSampleReader';
import { StepTestVad } from '../../Step/StepTestHarness';

const SAMPLES_PER_FRAME = 512;
const BYTES_PER_SAMPLE = 2;
const FRAME_MS = 32;

const makeReader = (nbFrames: number): { reader: RecordingSampleReader; read: jest.Mock } => {
    const bytes = new Uint8Array(nbFrames * SAMPLES_PER_FRAME * BYTES_PER_SAMPLE);
    const read = jest.fn(async (startSample: number, endSample: number) => {
        const startByte = startSample * BYTES_PER_SAMPLE;
        const endByte = endSample * BYTES_PER_SAMPLE;
        const data = new Uint8Array(endByte - startByte);
        for (let index = startByte; index < endByte; index++) {
            data[index - startByte] = bytes[index] as number;
        }

        return new Float32Array(endSample - startSample);
    });

    return { reader: { read } as unknown as RecordingSampleReader, read };
};

describe('VoiceActivityTraceBuilder', () => {
    const builder = (): VoiceActivityTraceBuilder => new VoiceActivityTraceBuilder();

    it('builds voiced intervals from the hysteresis state machine across chunks', async () => {
        const probabilities = [0.1, 0.5, 0.4, 0.2, 0.1, 0.6, 0.5, 0.1];
        const vad = new StepTestVad(probabilities);
        const { reader } = makeReader(probabilities.length);
        const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration: probabilities.length * FRAME_MS });

        const trace = await builder().build(encounter, reader, vad.asVad());

        expect(vad.reset).toHaveBeenCalledTimes(1);
        expect(vad.run).toHaveBeenCalledTimes(probabilities.length);
        expect(trace.toJson()).toEqual([
            [FRAME_MS, FRAME_MS * 3],
            [FRAME_MS * 5, FRAME_MS * 7],
        ]);
    });

    it('keeps a single frame in the gray band inside the open run', async () => {
        const vad = new StepTestVad([0.6, 0.4, 0.1]);
        const { reader } = makeReader(3);
        const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration: 3 * FRAME_MS });

        const trace = await builder().build(encounter, reader, vad.asVad());

        expect(trace.toJson()).toEqual([[0, FRAME_MS * 2]]);
    });

    it('closes an open run at the end of the stream and reads no audio for a zero duration', async () => {
        const vad = new StepTestVad([0.9, 0.8]);
        const { reader } = makeReader(2);
        const encounter = new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-1', totalDuration: 2 * FRAME_MS });

        const trace = await builder().build(encounter, reader, vad.asVad());
        const empty = await builder().build(new Encounter({ therapistId: 'therapist-1', uuid: 'encounter-2', totalDuration: 0 }), reader, vad.asVad());

        expect(trace.toJson()).toEqual([[0, FRAME_MS * 2]]);
        expect(empty.toJson()).toEqual([]);
    });

    it('accumulates the same trace from arbitrary chunk splits and resets the vad once', async () => {
        const probabilities = [0.1, 0.5, 0.4, 0.2, 0.1, 0.6, 0.5, 0.1];
        const vad = new StepTestVad(probabilities);
        const accumulator = new VoiceActivityTraceBuilder().createAccumulator(vad.asVad());
        const samples = new Float32Array(probabilities.length * SAMPLES_PER_FRAME);

        await accumulator.consume(samples.subarray(0, 300));
        await accumulator.consume(samples.subarray(300));

        expect(vad.reset).toHaveBeenCalledTimes(1);
        expect(vad.run).toHaveBeenCalledTimes(probabilities.length);
        expect(accumulator.buildTrace().toJson()).toEqual([
            [FRAME_MS, FRAME_MS * 3],
            [FRAME_MS * 5, FRAME_MS * 7],
        ]);
    });

    it('replays a persisted probability track through the same hysteresis without running the model', async () => {
        const probabilities = [0.1, 0.5, 0.4, 0.2, 0.1, 0.6, 0.5, 0.1];
        const samples = new Float32Array(probabilities.length * SAMPLES_PER_FRAME);
        const sileroVad = new StepTestVad(probabilities);
        const sileroAccumulator = new VoiceActivityTraceBuilder().createAccumulator(sileroVad.asVad());
        await sileroAccumulator.consume(samples);

        const trackVad = new StepTestVad(probabilities);
        const trackAccumulator = new VoiceActivityTraceBuilder().createAccumulator(
            trackVad.asVad(),
            new VadProbabilityTrack(Float32Array.from(probabilities)),
        );
        await trackAccumulator.consume(samples);

        expect(trackVad.run).not.toHaveBeenCalled();
        expect(trackVad.reset).not.toHaveBeenCalled();
        expect(trackAccumulator.buildTrace().toJson()).toEqual(sileroAccumulator.buildTrace().toJson());
    });
});
