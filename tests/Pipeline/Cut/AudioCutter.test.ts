/**
 * AudioCutter Tests - ZOMBIE Methodology (v3 spoken phrase policy)
 *
 * Z - Zero: silence only, no voice at all
 * O - One: a single voiced phrase returned whole, short runs are never dropped
 * M - Many: runs merged across short silences, separated at long gaps
 * B - Boundaries: 5 s minimum phrase, closing speech gap of 16 segments, 30 s
 *     energy cut, quietest-frame cut point, margins of ~200 ms
 * I - Interfaces: one continuous segment per input, absolute stream clock
 * E - Exceptions: wrong segment size, invalid constructor args
 */

import { PipelineException } from '@/Exception';
import type { VadConfig } from '@/InferenceModel/Vad';
import { AudioCutter } from '../../../src/Pipeline/Cut/AudioCutter';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { AudioCutterTuning } from '../../../src/Pipeline/Cut/Value/AudioCutterTuning';
import { CutPhrase } from '../../../src/Pipeline/Cut/Value/CutPhrase';
import { CutPhraseBuilder } from '../../../src/Pipeline/Cut/CutPhraseBuilder';
import { PreRoll } from '../../../src/Pipeline/Cut/PreRoll';
import { AudioPhrase } from '../../../src/Pipeline/Cut/AudioPhrase';
import { AudioPhraseSplitPointFinder } from '../../../src/Pipeline/Cut/AudioPhraseSplitPointFinder';
import { AudioPhraseVoicing } from '../../../src/Pipeline/Cut/AudioPhraseVoicing';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SEGMENT_MS = 32;
const VOICED = 0.9;
const SILENT = 0.05;
const PIT = 0.1;
const CUTTER_POLICY = AudioCutterPolicy.createForAsr(30000);
const PARAKEET_POLICY = AudioCutterPolicy.createForAsr(27_500, new AudioCutterTuning(17_400, 4, 448));
const MAX_RUN_SAMPLES = (CUTTER_POLICY.maxRunMs * SAMPLE_RATE_HZ) / 1000;
const ENCODER_ENVELOPE_MS = 28_000;

type ProbabilityBlock = readonly [probability: number, nbFrames: number];

const makeCollaborators = () => {
    const phrase = new AudioPhrase(
        new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
        new AudioPhraseVoicing(CUTTER_POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
        WINDOW_SAMPLES,
        SAMPLE_RATE_HZ,
    );

    return {
        phrase,
        preRoll: new PreRoll(CUTTER_POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
        runSplitPoint: new AudioPhraseSplitPointFinder(CUTTER_POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
    };
};

const makeCutter = (): AudioCutter => {
    const collaborators = makeCollaborators();

    return new AudioCutter(
        WINDOW_SAMPLES,
        CUTTER_POLICY,
        collaborators.phrase,
        collaborators.preRoll,
        collaborators.runSplitPoint,
    );
};

const binaryFrame = (isVoiced: boolean): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill(isVoiced ? 1 : 0);

    return segment;
};

const indexedFrame = (segmentIndex: number): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill((segmentIndex + 1) * 10);

    return segment;
};

const flatFrame = (): Float32Array => {
    const segment = new Float32Array(WINDOW_SAMPLES);
    segment.fill(101);

    return segment;
};

const probabilitiesOf = (blocks: readonly ProbabilityBlock[]): number[] => {
    const probabilities: number[] = [];
    for (const block of blocks) {
        for (let index = 0; index < block[1]; index += 1) {
            probabilities.push(block[0]);
        }
    }

    return probabilities;
};

/** Feeds the whole scenario then flushes; returns every collected input in order. */
const runScenario = (
    blocks: readonly ProbabilityBlock[],
    frameFactory: (segmentIndex: number) => Float32Array,
    probabilityOverrides: Map<number, number> = new Map(),
): CutPhrase[] => {
    const cutter = makeCutter();
    const probabilities = probabilitiesOf(blocks);
    const collected: CutPhrase[] = [];
    for (let index = 0; index < probabilities.length; index += 1) {
        const input = cutter.cut(frameFactory(index), probabilityOverrides.get(index) ?? probabilities[index]);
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

const runPolicyScenario = (
    policy: AudioCutterPolicy,
    blocks: readonly ProbabilityBlock[],
    frameFactory: (segmentIndex: number) => Float32Array,
    probabilityOverrides: Map<number, number> = new Map(),
): CutPhrase[] => {
    const cutter = AudioCutter.createForVadConfig(
        { windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ } as VadConfig,
        policy,
    );
    const probabilities = probabilitiesOf(blocks);
    const collected: CutPhrase[] = [];
    for (let index = 0; index < probabilities.length; index += 1) {
        const input = cutter.cut(frameFactory(index), probabilityOverrides.get(index) ?? probabilities[index]);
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

/** Feeds only the given number of segments; returns every input the cutter closed during the feed. */
const feedFrames = (
    cutter: AudioCutter,
    nbFrames: number,
    frameFactory: (segmentIndex: number) => Float32Array,
    probability: number,
    firstFrameIndex = 0,
): CutPhrase[] => {
    const collected: CutPhrase[] = [];
    for (let index = firstFrameIndex; index < firstFrameIndex + nbFrames; index += 1) {
        const input = cutter.cut(frameFactory(index), probability);
        if (input !== null) {
            collected.push(input);
        }
    }

    return collected;
};

const frameCountOf = (input: CutPhrase): number => input.getSamples().length / WINDOW_SAMPLES;

describe('AudioCutter - ZOMBIE Tests (v3 policy)', () => {
    describe('Z - Zero Tests', () => {
        it('should return nothing when the stream stays silent', () => {
            const inputs = runScenario([[SILENT, 100]], (index) => binaryFrame(false));

            expect(inputs).toEqual([]);
            expect(inputs.length).toBe(0);
        });

        it('should return nothing at end of stream while waiting for voice', () => {
            const cutter = makeCutter();

            feedFrames(cutter, 20, (index) => binaryFrame(false), SILENT);

            expect(cutter.flushOpenPhrase()).toBeNull();
        });

        it('should return nothing on the opening voiced segment', () => {
            const cutter = makeCutter();

            expect(cutter.cut(binaryFrame(true), VOICED)).toBeNull();
        });
    });

    describe('O - One Tests', () => {
        it('should return a single short voiced phrase at end of stream (no phrase is ever dropped)', () => {
            const inputs = runScenario([[VOICED, 10]], (index) => binaryFrame(true));

            expect(inputs).toHaveLength(1);
            expect(inputs[0].getSegments()).toHaveLength(1);
            expect(frameCountOf(inputs[0])).toBe(10);
            expect(inputs[0].startMs).toBe(0);
            expect(inputs[0].endMs).toBe(10 * SEGMENT_MS);
        });

        it('should return one phrase with pre-roll, voice and trailing silence at end of stream', () => {
            const inputs = runScenario([[SILENT, 60], [VOICED, 100], [SILENT, 3]], (index) =>
                index < 60 ? binaryFrame(false) : binaryFrame(true),
            );

            expect(inputs).toHaveLength(1);
            expect(inputs[0].getSegments()).toHaveLength(1);
            expect(frameCountOf(inputs[0])).toBe(109);
            expect(inputs[0].startMs).toBe(54 * SEGMENT_MS);
            expect(inputs[0].endMs).toBe(163 * SEGMENT_MS);
            expect(inputs[0].getSamples().length).toBe(109 * WINDOW_SAMPLES);
        });
    });

    describe('M - Many Tests', () => {
        it('should keep one continuous segment across a short silence and store that silence in the audio', () => {
            const inputs = runScenario(
                [[SILENT, 20], [VOICED, 100], [SILENT, 10], [VOICED, 100], [SILENT, 3]],
                (index) => binaryFrame(index >= 20 && index < 230 && (index < 120 || index >= 130)),
            );

            expect(inputs).toHaveLength(1);
            expect(inputs[0].getSegments()).toHaveLength(1);
            expect(frameCountOf(inputs[0])).toBe(219);

            const samples = inputs[0].getSamples();
            const gapStart = (120 - 14) * WINDOW_SAMPLES;
            expect(samples[6 * WINDOW_SAMPLES]).toBe(1);
            expect(samples[gapStart - 1]).toBe(1);
            expect(samples[gapStart]).toBe(0);
            expect(samples[(130 - 14) * WINDOW_SAMPLES]).toBe(1);
        });

        it('should return two segments at a long silence with ~200 ms margins and no voiced overlap', () => {
            const inputs = runScenario(
                [[SILENT, 20], [VOICED, 200], [SILENT, 22], [VOICED, 200]],
                (index) => binaryFrame((index >= 20 && index < 220) || index >= 242),
            );

            expect(inputs).toHaveLength(2);
            expect(frameCountOf(inputs[0])).toBe(212);
            expect(inputs[0].startMs).toBe(14 * SEGMENT_MS);
            expect(inputs[0].endMs).toBe(226 * SEGMENT_MS);
            expect(frameCountOf(inputs[1])).toBe(206);
            expect(inputs[1].startMs).toBe(236 * SEGMENT_MS);

            const tail = inputs[0].getSamples();
            const head = inputs[1].getSamples();
            for (let index = (212 - 6) * WINDOW_SAMPLES; index < 212 * WINDOW_SAMPLES; index += 1) {
                expect(tail[index]).toBe(0);
            }
            for (let index = 0; index < 6 * WINDOW_SAMPLES; index += 1) {
                expect(head[index]).toBe(0);
            }
            expect(head[6 * WINDOW_SAMPLES]).toBe(1);
        });

        it('should keep stored segments in stream order inside every collected input', () => {
            const inputs = runScenario([[SILENT, 20], [VOICED, 150], [SILENT, 16]], (index) => indexedFrame(index));

            expect(inputs).toHaveLength(1);
            const samples = inputs[0].getSamples();
            expect(samples[0]).toBe(15 * 10);
            expect(samples[(100 - 14) * WINDOW_SAMPLES]).toBe(101 * 10);
            expect(samples[(175 - 14) * WINDOW_SAMPLES]).toBe(176 * 10);
        });
    });

    describe('B - Boundary Tests', () => {
        it('should never isolate a segment shorter than 5 s: it absorbs what follows', () => {
            const cutter = makeCutter();
            const voicedFactory = (index: number): Float32Array => binaryFrame(index >= 20 && index < 70);

            feedFrames(cutter, 20, () => binaryFrame(false), SILENT);
            expect(feedFrames(cutter, 50, voicedFactory, VOICED, 20)).toEqual([]);
            expect(feedFrames(cutter, 30, () => binaryFrame(false), SILENT, 70)).toEqual([]);
            expect(feedFrames(cutter, 50, () => binaryFrame(true), VOICED, 100)).toEqual([]);

            const input = cutter.flushOpenPhrase();
            expect(input).not.toBeNull();
            expect(input?.getSegments()).toHaveLength(1);
            expect(frameCountOf(input as CutPhrase)).toBe(136);
            expect((input as CutPhrase).endMs - (input as CutPhrase).startMs).toBe(136 * SEGMENT_MS);
        });

        it('should return only once the 16-segment silence break closes a phrase of at least 5 s', () => {
            const cutter = makeCutter();
            const voicedFactory = (index: number): Float32Array => binaryFrame(index >= 20 && index < 170);

            feedFrames(cutter, 20, () => binaryFrame(false), SILENT);
            feedFrames(cutter, 150, voicedFactory, VOICED, 20);
            expect(feedFrames(cutter, 15, () => binaryFrame(false), SILENT, 170)).toEqual([]);

            const inputs = feedFrames(cutter, 1, () => binaryFrame(false), SILENT, 185);
            expect(inputs).toHaveLength(1);
            expect(frameCountOf(inputs[0])).toBe(162);
            expect(inputs[0].endMs - inputs[0].startMs).toBe(162 * SEGMENT_MS);
        });

        it('should energy-split continuous speech past 30 s and keep every segment under the cap', () => {
            const inputs = runScenario([[SILENT, 20], [VOICED, 1100]], (index) => indexedFrame(index));

            expect(inputs).toHaveLength(2);
            expect(frameCountOf(inputs[0])).toBe(781);
            expect(inputs[0].startMs).toBe(14 * SEGMENT_MS);
            expect(inputs[0].endMs).toBe(795 * SEGMENT_MS);
            expect(inputs[0].getSamples().length).toBeLessThanOrEqual(MAX_RUN_SAMPLES);
            expect(frameCountOf(inputs[1])).toBe(325);
            expect(inputs[1].startMs).toBe(inputs[0].endMs);
        });

        it('should cut at the quietest non-voiced frame of the search tail', () => {
            const probabilityOverrides = new Map<number, number>([[814, PIT]]);
            const inputs = runScenario([[SILENT, 20], [VOICED, 1100]], () => flatFrame(), probabilityOverrides);

            expect(inputs).toHaveLength(2);
            expect(frameCountOf(inputs[0])).toBe(801);
            expect(inputs[0].endMs).toBe(815 * SEGMENT_MS);
            expect(inputs[1].startMs).toBe(815 * SEGMENT_MS);
            expect(frameCountOf(inputs[1])).toBe(305);
        });

        it('should return every segment under the cap across a long multi-split stream', () => {
            const inputs = runScenario([[SILENT, 20], [VOICED, 3000]], (index) => indexedFrame(index));

            expect(inputs).toHaveLength(4);
            expect(frameCountOf(inputs[0])).toBe(781);
            expect(frameCountOf(inputs[1])).toBe(781);
            expect(frameCountOf(inputs[2])).toBe(781);
            expect(frameCountOf(inputs[3])).toBe(663);
            for (const input of inputs) {
                expect(input.getSamples().length).toBeLessThanOrEqual(MAX_RUN_SAMPLES);
            }
        });

        it('should cut continuous speech at the longest micro-pause under the Parakeet profile and stay under 28 s', () => {
            const probabilityOverrides = new Map<number, number>();
            for (let index = 700; index < 704; index += 1) {
                probabilityOverrides.set(index, PIT);
            }
            probabilityOverrides.set(820, PIT);
            const inputs = runPolicyScenario(
                PARAKEET_POLICY,
                [[SILENT, 20], [VOICED, 1100]],
                () => flatFrame(),
                probabilityOverrides,
            );

            expect(inputs).toHaveLength(2);
            expect(frameCountOf(inputs[0])).toBe(690);
            expect(inputs[0].endMs).toBe(704 * SEGMENT_MS);
            expect(inputs[1].startMs).toBe(inputs[0].endMs);
            expect(inputs.every((input) => input.endMs - input.startMs <= ENCODER_ENVELOPE_MS)).toBe(true);
        });

        it('should keep the Parakeet tail padding while preserving the next pre-roll', () => {
            const inputs = runPolicyScenario(
                PARAKEET_POLICY,
                [[SILENT, 20], [VOICED, 160], [SILENT, 16], [VOICED, 160], [SILENT, 16]],
                (index) => binaryFrame((index >= 20 && index < 180) || (index >= 196 && index < 356)),
            );

            expect(inputs).toHaveLength(2);
            expect(frameCountOf(inputs[0])).toBe(176);
            expect(inputs[0].startMs).toBe(14 * SEGMENT_MS);
            expect(inputs[0].endMs).toBe((14 + 176) * SEGMENT_MS);
            expect(inputs[1].startMs).toBe(inputs[0].endMs);
            expect(frameCountOf(inputs[1])).toBe(176);
        });

        it('should keep the Whisper 200 ms margins through the VAD-config factory', () => {
            const inputs = runPolicyScenario(
                CUTTER_POLICY,
                [[SILENT, 20], [VOICED, 160], [SILENT, 16], [VOICED, 160], [SILENT, 16]],
                (index) => binaryFrame((index >= 20 && index < 180) || (index >= 196 && index < 356)),
            );

            expect(inputs).toHaveLength(2);
            expect(frameCountOf(inputs[0])).toBe(172);
            expect(inputs[0].endMs).toBe((14 + 172) * SEGMENT_MS);
            expect(inputs[1].startMs).toBe(190 * SEGMENT_MS);
            expect(inputs[1].startMs - inputs[0].endMs).toBe(4 * SEGMENT_MS);
        });

        it('should return nothing after reset even mid-phrase', () => {
            const cutter = makeCutter();

            feedFrames(cutter, 100, () => binaryFrame(true), VOICED);
            cutter.reset();

            expect(cutter.flushOpenPhrase()).toBeNull();
            expect(feedFrames(cutter, 10, () => binaryFrame(false), SILENT)).toEqual([]);
        });
    });

    describe('I - Interface Tests', () => {
        it('should assemble its full cutting stack from the VAD config', () => {
            const config = { windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ } as VadConfig;
            const cutter = AudioCutter.createForVadConfig(config, CUTTER_POLICY);
            const collected: CutPhrase[] = [];
            const scenario = probabilitiesOf([[SILENT, 60], [VOICED, 100], [SILENT, 3]]);

            scenario.forEach((probability, index) => {
                const input = cutter.cut(index < 60 ? binaryFrame(false) : binaryFrame(true), probability);
                if (input !== null) {
                    collected.push(input);
                }
            });
            const finalInput = cutter.flushOpenPhrase();
            if (finalInput !== null) {
                collected.push(finalInput);
            }

            expect(collected).toHaveLength(1);
            expect(frameCountOf(collected[0])).toBe(109);
            expect(collected[0].startMs).toBe(54 * SEGMENT_MS);
        });

        it('should expose one continuous segment per input on the absolute stream clock', () => {
            const inputs = runScenario(
                [[SILENT, 20], [VOICED, 150], [SILENT, 16], [VOICED, 150], [SILENT, 5]],
                (index) => binaryFrame(index >= 20 && index < 336),
            );

            expect(inputs).toHaveLength(2);
            for (const input of inputs) {
                expect(input.getSegments()).toHaveLength(1);
                const segment = input.getSegments()[0];
                expect(segment.offsetInInput).toBe(0);
                expect(segment.startMs).toBe(input.startMs);
                expect(segment.endMs).toBe(input.endMs);
                expect(segment.streamStartSample).toBe(input.startMs * 16);
                expect(input.endMs - input.startMs).toBe(input.getSamples().length / 16);
            }
            expect(inputs[1].startMs).toBeGreaterThan(inputs[0].endMs - 6 * SEGMENT_MS);
        });
    });

    describe('E - Exception Tests', () => {
        it('should reject a segment with a length different from windowSamples', () => {
            const cutter = makeCutter();

            expect(() => cutter.cut(binaryFrame(true).subarray(0, 100), VOICED)).toThrow(PipelineException);
        });

        it('should reject a zero segment size', () => {
            const collaborators = makeCollaborators();

            expect(() =>
                new AudioCutter(
                    0,
                    CUTTER_POLICY,
                    collaborators.phrase,
                    collaborators.preRoll,
                    collaborators.runSplitPoint,
                ),
            ).toThrow(PipelineException);
        });
    });
});
