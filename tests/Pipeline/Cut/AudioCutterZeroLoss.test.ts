/**
 * AudioCutter Zero-Loss Tests - the v3 invariant: every voiced segment fed to
 * the cutter appears in exactly one collected CutPhrase (512 samples, no
 * duplication, no loss). Silence may only be absent in the middle of long
 * gaps. Every input stays a contiguous, ordered, sub-30 s slice of the stream.
 *
 * Each segment encodes its stream index in its samples (index * 1000 + 7,
 * exact in float32 for these lengths) so emissions can be counted globally.
 */

import { AudioCutter } from '../../../src/Pipeline/Cut/AudioCutter';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import type { CutPhrase } from '../../../src/Pipeline/Cut/Value/CutPhrase';
import { CutPhraseBuilder } from '../../../src/Pipeline/Cut/CutPhraseBuilder';
import { PreRoll } from '../../../src/Pipeline/Cut/PreRoll';
import { AudioPhrase } from '../../../src/Pipeline/Cut/AudioPhrase';
import { AudioPhraseSplitPointFinder } from '../../../src/Pipeline/Cut/AudioPhraseSplitPointFinder';
import { AudioPhraseVoicing } from '../../../src/Pipeline/Cut/AudioPhraseVoicing';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const VOICED = 0.9;
const SILENT = 0.05;
const CUTTER_POLICY = AudioCutterPolicy.createForAsr(30000);
const MAX_RUN_SAMPLES = (CUTTER_POLICY.maxRunMs * SAMPLE_RATE_HZ) / 1000;
const ENCODING_STRIDE = 1000;
const ENCODING_OFFSET = 7;

type ProbabilityBlock = readonly [probability: number, nbFrames: number];

const encodedFrame = (segmentIndex: number): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill(segmentIndex * ENCODING_STRIDE + ENCODING_OFFSET);

    return segment;
};

const encodedValueOf = (segmentIndex: number): number => segmentIndex * ENCODING_STRIDE + ENCODING_OFFSET;

const probabilitiesOf = (blocks: readonly ProbabilityBlock[]): number[] => {
    const probabilities: number[] = [];
    for (const block of blocks) {
        for (let index = 0; index < block[1]; index += 1) {
            probabilities.push(block[0]);
        }
    }

    return probabilities;
};

const voicedFrameIndices = (blocks: readonly ProbabilityBlock[]): number[] => {
    const indices: number[] = [];
    let streamIndex = 0;
    for (const block of blocks) {
        if (block[0] >= CUTTER_POLICY.voicing.voicedThreshold) {
            for (let index = streamIndex; index < streamIndex + block[1]; index += 1) {
                indices.push(index);
            }
        }
        streamIndex += block[1];
    }

    return indices;
};

const runStream = (blocks: readonly ProbabilityBlock[]): CutPhrase[] => {
    const cutter = new AudioCutter(
        WINDOW_SAMPLES,
        CUTTER_POLICY,
        new AudioPhrase(
            new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
            new AudioPhraseVoicing(CUTTER_POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
            WINDOW_SAMPLES,
            SAMPLE_RATE_HZ,
        ),
        new PreRoll(CUTTER_POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
        new AudioPhraseSplitPointFinder(CUTTER_POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
    );
    const probabilities = probabilitiesOf(blocks);
    const collected: CutPhrase[] = [];
    for (let index = 0; index < probabilities.length; index += 1) {
        const input = cutter.cut(encodedFrame(index), probabilities[index]);
        if (input !== null) {
            collected.push(input);
        }
    }
    const finalInput = cutter.flushOpenPhrase();
    if (finalInput !== null) {
        collected.push(finalInput);
    }

    return collected;
};

const countSamples = (inputs: readonly CutPhrase[]): Map<number, number> => {
    const counts = new Map<number, number>();
    for (const input of inputs) {
        for (const sample of input.getSamples()) {
            counts.set(sample, (counts.get(sample) ?? 0) + 1);
        }
    }

    return counts;
};

const expectZeroLossInvariants = (inputs: readonly CutPhrase[]): void => {
    expect(inputs.length).toBeGreaterThan(0);
    let previousStreamEndSample = 0;
    for (const input of inputs) {
        expect(input.getSegments()).toHaveLength(1);
        const segment = input.getSegments()[0];
        expect(segment.offsetInInput).toBe(0);
        expect(segment.startMs).toBe(input.startMs);
        expect(segment.endMs).toBe(input.endMs);
        expect(segment.streamStartSample).toBeGreaterThanOrEqual(previousStreamEndSample);
        expect(segment.streamStartSample).toBe(input.startMs * 16);
        expect(input.endMs - input.startMs).toBe(input.getSamples().length / 16);
        expect(input.getSamples().length % WINDOW_SAMPLES).toBe(0);
        expect(input.getSamples().length).toBeLessThanOrEqual(MAX_RUN_SAMPLES);
        previousStreamEndSample = segment.getStreamEndSample();
    }
};

const expectFramesInStreamOrder = (input: CutPhrase): void => {
    const samples = input.getSamples();
    const nbFrames = samples.length / WINDOW_SAMPLES;
    let previousValue = -1;
    for (let segmentIndex = 0; segmentIndex < nbFrames; segmentIndex += 1) {
        const value = samples[segmentIndex * WINDOW_SAMPLES];
        expect(value).toBeGreaterThan(previousValue);
        expect(value % ENCODING_STRIDE).toBe(ENCODING_OFFSET);
        previousValue = value;
    }
};

const expectVoicedSamplesCountedExactlyOnce = (
    counts: Map<number, number>,
    frameIndices: readonly number[],
): void => {
    for (const index of frameIndices) {
        expect(counts.get(encodedValueOf(index))).toBe(WINDOW_SAMPLES);
    }
};

const expectSilenceAbsent = (counts: Map<number, number>, fromIndex: number, untilIndex: number): void => {
    for (let index = fromIndex; index < untilIndex; index += 1) {
        expect(counts.get(encodedValueOf(index))).toBeUndefined();
    }
};

describe('AudioCutter - Zero Loss', () => {
    it('mixed speech pattern: every voiced segment is collected exactly once, long-gap silence is dropped', () => {
        const blocks: readonly ProbabilityBlock[] = [
            [SILENT, 30],
            [VOICED, 200],
            [SILENT, 8],
            [VOICED, 100],
            [SILENT, 40],
            [VOICED, 60],
            [SILENT, 30],
            [VOICED, 700],
            [SILENT, 20],
        ];

        const inputs = runStream(blocks);

        expect(inputs).toHaveLength(2);
        expectZeroLossInvariants(inputs);
        for (const input of inputs) {
            expectFramesInStreamOrder(input);
        }
        expectVoicedSamplesCountedExactlyOnce(countSamples(inputs), voicedFrameIndices(blocks));
        expectSilenceAbsent(countSamples(inputs), 344, 372);
    });

    it('continuous speech past 30 s: energy splits preserve every voiced sample exactly once', () => {
        const blocks: readonly ProbabilityBlock[] = [[SILENT, 20], [VOICED, 3000]];

        const inputs = runStream(blocks);

        expect(inputs).toHaveLength(4);
        expectZeroLossInvariants(inputs);
        for (const input of inputs) {
            expectFramesInStreamOrder(input);
        }
        expectVoicedSamplesCountedExactlyOnce(countSamples(inputs), voicedFrameIndices(blocks));
        expectSilenceAbsent(countSamples(inputs), 0, 14);
    });
});
