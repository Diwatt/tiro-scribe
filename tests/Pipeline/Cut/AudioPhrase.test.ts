/**
 * AudioPhrase Tests - ZOMBIE Methodology
 *
 * Z - Zero: a run never opened stores nothing and closes nothing
 * O - One: one opened window lands at its stream position
 * M - Many: padding windows and appends keep consecutive stream anchors
 * B - Boundaries: cut at the silence frame minus the trailing padding,
 *     capped to the max window
 * I - Interfaces: geometry conversions (ms, samples) stay consistent
 * E - Exceptions: invalid constructor args
 */

import { PipelineException } from '@/Exception';
import { AudioCutterPolicy } from '../../../src/Pipeline/Cut/AudioCutterPolicy';
import { CutPhraseBuilder } from '../../../src/Pipeline/Cut/CutPhraseBuilder';
import { AudioPhrase } from '../../../src/Pipeline/Cut/AudioPhrase';
import { AudioPhraseSplitPoint } from '../../../src/Pipeline/Cut/AudioPhraseSplitPoint';
import { AudioPhraseVoiceLog } from '../../../src/Pipeline/Cut/AudioPhraseVoiceLog';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const WINDOW_MS = 32;
const VOICED = 0.9;
const SILENT = 0.05;
const POLICY = AudioCutterPolicy.createForAsr(30000);
const SMALL_MAX_POLICY = new AudioCutterPolicy(640, 96, 64, 512, 960, 64, 0.5, 0.35, 1);

const makeRun = (policy: AudioCutterPolicy = POLICY): AudioPhrase =>
    new AudioPhrase(
        new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
        new AudioPhraseVoiceLog(policy, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
        WINDOW_SAMPLES,
        SAMPLE_RATE_HZ,
    );

const window = (value: number): Float32Array => {
    const samples = new Float32Array(WINDOW_SAMPLES);
    samples.fill(value);

    return samples;
};

const appendSilence = (run: AudioPhrase, nbWindows: number): void => {
    for (let index = 0; index < nbWindows; index += 1) {
        run.append(window(5), SILENT);
    }
};

const appendVoiced = (run: AudioPhrase, nbWindows: number): void => {
    for (let index = 0; index < nbWindows; index += 1) {
        run.append(window(1), VOICED);
    }
};

describe('AudioPhrase', () => {
    it('stores nothing on a fresh run', () => {
        const run = makeRun();

        expect(run.getDurationMs()).toBe(0);
        expect(run.hasClosingGap()).toBe(false);
        expect(run.flushAll()).toBeNull();
    });

    it('lands the opened window at its stream position', () => {
        const run = makeRun();

        run.startAt(100 * WINDOW_SAMPLES, [], window(1), VOICED);

        const input = run.flushAll();
        expect(input?.startMs).toBe(100 * WINDOW_MS);
        expect(input?.getSamples().length).toBe(WINDOW_SAMPLES);
    });

    it('advances the stream anchor on every append', () => {
        const run = makeRun();

        run.startAt(100 * WINDOW_SAMPLES, [], window(1), VOICED);
        run.append(window(1), VOICED);

        expect(run.getDurationMs()).toBe(2 * WINDOW_MS);
        const input = run.flushAll();
        expect(input?.endMs).toBe(102 * WINDOW_MS);
    });

    it('stores the padding windows ahead of the opened window on the stream clock', () => {
        const run = makeRun();

        run.startAt(10 * WINDOW_SAMPLES, [window(7), window(8)], window(9), VOICED);
        run.append(window(9), VOICED);

        expect(run.getDurationMs()).toBe(4 * WINDOW_MS);
        const input = run.flushAll();
        expect(input?.startMs).toBe(8 * WINDOW_MS);
        expect(input?.getSamples()[0]).toBe(7);
        expect(input?.getSamples()[WINDOW_SAMPLES]).toBe(8);
        expect(input?.getSamples()[2 * WINDOW_SAMPLES]).toBe(9);
    });

    it('cuts at the silence frame minus the trailing padding and hands that padding back', () => {
        const run = makeRun();
        run.startAt(100 * WINDOW_SAMPLES, [], window(1), VOICED);
        appendSilence(run, 20);

        const input = run.cutAtLastSilence(2, POLICY.maxRunMs);
        expect(input?.getSamples().length).toBe(3 * WINDOW_SAMPLES);
        expect(input?.startMs).toBe(100 * WINDOW_MS);

        const padding = run.closeForNextPhrase(2);
        expect(padding).toHaveLength(2);
        expect(padding[0].every((sample) => sample === 5)).toBe(true);
        expect(run.flushAll()).toBeNull();
        expect(run.hasClosingGap()).toBe(false);
    });

    it('never cuts past the max window even with a long silence trailing', () => {
        const run = makeRun(SMALL_MAX_POLICY);
        run.startAt(0, [], window(1), VOICED);
        appendVoiced(run, 24);
        appendSilence(run, 16);

        const input = run.cutAtLastSilence(2, SMALL_MAX_POLICY.maxRunMs);

        expect(input?.getSamples().length).toBe(20 * WINDOW_SAMPLES);
        expect(run.getDurationMs()).toBe(21 * WINDOW_MS);
    });

    it('splits at the quietest frame and keeps the voice log tail for the continuation run', () => {
        const run = makeRun();
        run.startAt(0, [], window(1), VOICED);
        appendVoiced(run, 19);
        const splitPoint = { getNbWindowsBeforeCut: jest.fn(() => 12) } as unknown as AudioPhraseSplitPoint;

        const input = run.splitAtQuietestFrame(splitPoint);

        expect(splitPoint.getNbWindowsBeforeCut).toHaveBeenCalledTimes(1);
        expect(input?.getSamples().length).toBe(12 * WINDOW_SAMPLES);
        expect(run.getDurationMs()).toBe(8 * WINDOW_MS);
    });

    it('rejects a non-positive window size or sample rate', () => {
        expect(() => makeRun()).not.toThrow();
        expect(
            () =>
                new AudioPhrase(
                    new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
                    new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
                    0,
                    SAMPLE_RATE_HZ,
                ),
        ).toThrow(PipelineException);
        expect(
            () =>
                new AudioPhrase(
                    new CutPhraseBuilder(WINDOW_SAMPLES, SAMPLE_RATE_HZ),
                    new AudioPhraseVoiceLog(POLICY, SAMPLE_RATE_HZ, WINDOW_SAMPLES),
                    WINDOW_SAMPLES,
                    -SAMPLE_RATE_HZ,
                ),
        ).toThrow(PipelineException);
    });
});
