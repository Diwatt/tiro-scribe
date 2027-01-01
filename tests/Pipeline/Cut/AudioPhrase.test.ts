/**
 * AudioPhrase Tests - ZOMBIE Methodology
 *
 * Z - Zero: a run never opened stores nothing and closes nothing
 * O - One: one opened segment lands at its stream position
 * M - Many: padding segments and appends keep consecutive stream anchors
 * B - Boundaries: cut at the silence frame minus the trailing padding,
 *     capped to the max segment
 * I - Interfaces: geometry conversions (ms, samples) stay consistent
 * E - Exceptions: invalid constructor args
 */

import { PipelineException } from '@/Exception';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/Value/AudioCutterPolicy';
import { AudioCutterTuning } from '../../../src/Pipeline/Cut/Value/AudioCutterTuning';
import { VoicingThreshold } from '../../../src/Pipeline/Cut/Value/VoicingThreshold';
import { CutPhraseBuilder } from '../../../src/Pipeline/Cut/CutPhraseBuilder';
import { AudioPhrase } from '../../../src/Pipeline/Cut/AudioPhrase';
import { AudioPhraseSplitPointFinder } from '../../../src/Pipeline/Cut/AudioPhraseSplitPointFinder';
import { AudioPhraseVoicing } from '../../../src/Pipeline/Cut/AudioPhraseVoicing';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SEGMENT_MS = 32;
const VOICED = 0.9;
const SILENT = 0.05;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const SMALL_MAX_POLICY = new AudioCutterPolicy(
    640,
    96,
    64,
    512,
    64,
    new AudioCutterTuning(960, 0, 64),
    new VoicingThreshold(0.5, 0.35, 1),
);

const makeRun = (policy: AudioCutterPolicy = POLICY): AudioPhrase =>
    new AudioPhrase(
        new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
        new AudioPhraseVoicing(policy, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
        WINDOW_SAMPLES,
        SAMPLE_RATE_HZ,
    );

const segment = (value: number): Float32Array => {
    const samples = new Float32Array(WINDOW_SAMPLES);
    samples.fill(value);

    return samples;
};

const appendSilence = (run: AudioPhrase, nbFrames: number): void => {
    for (let index = 0; index < nbFrames; index += 1) {
        run.append(segment(5), SILENT);
    }
};

const appendVoiced = (run: AudioPhrase, nbFrames: number): void => {
    for (let index = 0; index < nbFrames; index += 1) {
        run.append(segment(1), VOICED);
    }
};

describe('AudioPhrase', () => {
    it('stores nothing on a fresh run', () => {
        const run = makeRun();

        expect(run.getDurationMs()).toBe(0);
        expect(run.hasClosingGap()).toBe(false);
        expect(run.flushAll()).toBeNull();
    });

    it('lands the opened segment at its stream position', () => {
        const run = makeRun();

        run.startAt(100 * WINDOW_SAMPLES, [], segment(1), VOICED);

        const input = run.flushAll();
        expect(input?.startMs).toBe(100 * SEGMENT_MS);
        expect(input?.getSamples().length).toBe(WINDOW_SAMPLES);
    });

    it('advances the stream anchor on every append', () => {
        const run = makeRun();

        run.startAt(100 * WINDOW_SAMPLES, [], segment(1), VOICED);
        run.append(segment(1), VOICED);

        expect(run.getDurationMs()).toBe(2 * SEGMENT_MS);
        const input = run.flushAll();
        expect(input?.endMs).toBe(102 * SEGMENT_MS);
    });

    it('stores the padding segments ahead of the opened segment on the stream clock', () => {
        const run = makeRun();

        run.startAt(10 * WINDOW_SAMPLES, [segment(7), segment(8)], segment(9), VOICED);
        run.append(segment(9), VOICED);

        expect(run.getDurationMs()).toBe(4 * SEGMENT_MS);
        const input = run.flushAll();
        expect(input?.startMs).toBe(8 * SEGMENT_MS);
        expect(input?.getSamples()[0]).toBe(7);
        expect(input?.getSamples()[WINDOW_SAMPLES]).toBe(8);
        expect(input?.getSamples()[2 * WINDOW_SAMPLES]).toBe(9);
    });

    it('cuts at the silence frame minus the trailing padding and hands that padding back', () => {
        const run = makeRun();
        run.startAt(100 * WINDOW_SAMPLES, [], segment(1), VOICED);
        appendSilence(run, 20);

        const input = run.cutAtLastSilence(2, POLICY.maxRunMs);
        expect(input?.getSamples().length).toBe(3 * WINDOW_SAMPLES);
        expect(input?.startMs).toBe(100 * SEGMENT_MS);

        const padding = run.closeForNextPhrase(2);
        expect(padding).toHaveLength(2);
        expect(padding[0].every((sample) => sample === 5)).toBe(true);
        expect(run.flushAll()).toBeNull();
        expect(run.hasClosingGap()).toBe(false);
    });

    it('never cuts past the max segment even with a long silence trailing', () => {
        const run = makeRun(SMALL_MAX_POLICY);
        run.startAt(0, [], segment(1), VOICED);
        appendVoiced(run, 24);
        appendSilence(run, 16);

        const input = run.cutAtLastSilence(2, SMALL_MAX_POLICY.maxRunMs);

        expect(input?.getSamples().length).toBe(20 * WINDOW_SAMPLES);
        expect(run.getDurationMs()).toBe(21 * SEGMENT_MS);
    });

    it('splits at the quietest frame and keeps the voice log tail for the continuation run', () => {
        const run = makeRun();
        run.startAt(0, [], segment(1), VOICED);
        appendVoiced(run, 19);
        const splitPoint = { getNbFramesBeforeCut: jest.fn(() => 12) } as unknown as AudioPhraseSplitPointFinder;

        const input = run.splitAtQuietestFrame(splitPoint);

        expect(splitPoint.getNbFramesBeforeCut).toHaveBeenCalledTimes(1);
        expect(input?.getSamples().length).toBe(12 * WINDOW_SAMPLES);
        expect(run.getDurationMs()).toBe(8 * SEGMENT_MS);
    });

    it('rejects a non-positive segment size or sample rate', () => {
        expect(() => makeRun()).not.toThrow();
        expect(
            () =>
                new AudioPhrase(
                    new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
                    new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
                    0,
                    SAMPLE_RATE_HZ,
                ),
        ).toThrow(PipelineException);
        expect(
            () =>
                new AudioPhrase(
                    new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
                    new AudioPhraseVoicing(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
                    WINDOW_SAMPLES,
                    -SAMPLE_RATE_HZ,
                ),
        ).toThrow(PipelineException);
    });
});
