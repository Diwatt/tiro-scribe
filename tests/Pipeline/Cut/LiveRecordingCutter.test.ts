/**
 * LiveRecordingCutter tests - the live cutting stack over the capture lots.
 *
 * Z - Zero: a silent stream yields nothing, a gap yields nothing
 * O - One: the same PCM yields the exact offline card whatever the lot sizes
 * M - Many: gaps and lots interleave, the counter stays the absolute truth
 * B - Boundaries: the open phrase flushes at the end like the offline tail
 * E - Exceptions: a VAD failure propagates out of cutBytes
 *
 * The O case is the parity test the live pipeline plan requires: the live
 * card and the offline replay card must agree to the sample (well within the
 * 5 ms per-bound criterion) for the offline pass to become the fallback only.
 */

import type { AppLogger } from '@/Core/AppLogger';
import type { CutPhrase } from '../../../src/Pipeline/Cut/Value/CutPhrase';
import type { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { LiveRecordingCutter } from '../../../src/Pipeline/Cut/LiveRecordingCutter';
import { RecordingCutter } from '../../../src/Pipeline/Cut/RecordingCutter';
import { PipelineStopwatch } from '../../../src/Pipeline/Value/PipelineStopwatch';
import { SecureRecorder } from 'secure-recorder';
import type { DecryptedChunk, DecryptedStreamReader } from 'secure-recorder';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
const CUTTER_POLICY = AudioCutterPolicy.createForAsr(30000);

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

const makeVad = (probabilities: number[]): { getConfig: () => { windowSamples: number; sampleRateHz: number }; reset: jest.Mock; run: jest.Mock } => ({
    getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ }),
    reset: jest.fn(),
    run: jest.fn(async () => (probabilities.length > 0 ? (probabilities.shift() as number) : SILENT_PROBABILITY)),
});

const makeLot = (nbFrames: number, amplitude: number): Uint8Array => {
    const samples = new Int16Array(nbFrames * WINDOW_SAMPLES);
    samples.fill(amplitude);

    return new Uint8Array(samples.buffer);
};

const collectOfflineCard = async (probabilities: number[]): Promise<CutPhrase[]> => {
    const vad = makeVad([...probabilities]);
    const reader = new FakeReader([makeLot(20, 0), makeLot(100, 1000), makeLot(3, 0)]);
    jest.spyOn(SecureRecorder, 'openDecryptedStream').mockResolvedValue(reader as unknown as DecryptedStreamReader);
    const source = new RecordingCutter(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);

    const card: CutPhrase[] = [];
    for await (const phrase of source.cutAll('/fixtures/session.dat', new PipelineStopwatch())) {
        card.push(phrase);
    }

    return card;
};

const collectLiveCard = async (lotNbFrames: number[], probabilities: number[]): Promise<CutPhrase[]> => {
    const vad = makeVad([...probabilities]);
    const cutter = LiveRecordingCutter.open(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);

    const card: CutPhrase[] = [];
    for (const nbFrames of lotNbFrames) {
        card.push(...(await cutter.cutBytes(makeLot(nbFrames, 1000))));
    }
    const tail = cutter.flushOpenPhrase();
    if (tail !== null) {
        card.push(tail);
    }

    return card;
};

describe('LiveRecordingCutter', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should yield nothing on a silent stream', async () => {
        const probabilities = new Array(50).fill(SILENT_PROBABILITY);
        const cutter = LiveRecordingCutter.open(makeVad(probabilities) as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);

        const phrases = await cutter.cutBytes(makeLot(50, 0));

        expect(phrases).toEqual([]);
        expect(cutter.flushOpenPhrase()).toBeNull();
    });

    it('should advance the covered audio on a gap marker without producing any phrase', async () => {
        const probabilities = new Array(10).fill(SILENT_PROBABILITY);
        const cutter = LiveRecordingCutter.open(makeVad(probabilities) as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);
        const coveredBefore = cutter.getCoveredMs();

        cutter.coverGap(10 * WINDOW_SAMPLES);

        expect(cutter.getCoveredMs()).toBe(coveredBefore + 10 * 32);
        expect(await cutter.cutBytes(makeLot(10, 0))).toEqual([]);
    });

    it('should produce the exact offline card whatever the live lot sizes (parity, < 5 ms per bound)', async () => {
        const nbSilentFrames = 20;
        const nbVoicedFrames = 100;
        const nbTailFrames = 3;
        const probabilities = [
            ...new Array(nbSilentFrames).fill(SILENT_PROBABILITY),
            ...new Array(nbVoicedFrames).fill(VOICED_PROBABILITY),
            ...new Array(nbTailFrames).fill(SILENT_PROBABILITY),
        ];

        const offlineCard = await collectOfflineCard(probabilities);
        const liveCard = await collectLiveCard([19, 1, 47, 53, 3], probabilities);

        expect(offlineCard).toHaveLength(1);
        expect(liveCard).toHaveLength(offlineCard.length);

        for (let index = 0; index < offlineCard.length; index += 1) {
            expect(liveCard[index].startMs).toBeCloseTo(offlineCard[index].startMs, 5);
            expect(liveCard[index].endMs).toBeCloseTo(offlineCard[index].endMs, 5);
            expect(Math.abs(liveCard[index].startMs - offlineCard[index].startMs)).toBeLessThan(5);
            expect(Math.abs(liveCard[index].endMs - offlineCard[index].endMs)).toBeLessThan(5);
        }
    });

    it('should flush the open phrase at the end of the capture like the offline tail', async () => {
        const probabilities = [...new Array(100).fill(VOICED_PROBABILITY), ...new Array(3).fill(SILENT_PROBABILITY)];
        const vad = makeVad([...probabilities]);
        const cutter = LiveRecordingCutter.open(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);

        const midCard = await cutter.cutBytes(makeLot(103, 1000));

        expect(midCard).toEqual([]);
        const tail = cutter.flushOpenPhrase();

        expect(tail).not.toBeNull();
        expect(tail?.startMs).toBe(0);
        expect(tail?.endMs).toBe(103 * 32);
    });

    it('should let VAD failures propagate out of cutBytes', async () => {
        const vad = makeVad([]);
        vad.run.mockRejectedValueOnce(new Error('VAD bundle failure'));
        const cutter = LiveRecordingCutter.open(vad as unknown as Vad, new PcmSampleConverter(), CUTTER_POLICY);

        await expect(cutter.cutBytes(makeLot(2, 1000))).rejects.toThrow('VAD bundle failure');
    });
});
