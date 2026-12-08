/**
 * VadChunkingDiagnosis Tests - the chunking-invariance oracle of the cutting
 * stack: one continuous chunk and decrypted-size chunks must close identical
 * phrase bounds, and evaluate() reports both counts and bounds.
 */

import { VadChunkingDiagnosis } from '@/DevConsole/E2e/VadChunkingDiagnosis';
import type { AssertionResult } from '@/DevConsole/E2e/AssertionResult';
import type { Vad } from '@/InferenceModel/Vad';
import { PcmSampleConverter } from '@/Math';
import { AudioSegment, CutPhrase } from '@/Pipeline';

const WINDOW_SAMPLES = 512;
const SAMPLE_RATE_HZ = 16000;
const SILENT_PROBABILITY = 0.1;
const VOICED_PROBABILITY = 0.9;
/** Frames with speech; every other frame is silent. */
const VOICED_WINDOWS = new Set([2, 3, 4, 5, 6, 7, 8, 9, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);

const makePcm = (nbSamples: number): Uint8Array => {
    const samples = new Int16Array(nbSamples);
    samples.fill(1000);

    return new Uint8Array(samples.buffer);
};

const makeVad = (): { getConfig: () => { windowSamples: number; sampleRateHz: number }; reset: jest.Mock; run: jest.Mock } => {
    let nbFramesRun = 0;

    return {
        getConfig: () => ({ windowSamples: WINDOW_SAMPLES, sampleRateHz: SAMPLE_RATE_HZ }),
        reset: jest.fn(() => {
            nbFramesRun = 0;
        }),
        run: jest.fn(async () => {
            const segmentIndex = nbFramesRun;
            nbFramesRun += 1;

            return VOICED_WINDOWS.has(segmentIndex) ? VOICED_PROBABILITY : SILENT_PROBABILITY;
        }),
    };
};

const makePhrase = (startMs: number, endMs: number): CutPhrase => {
    const nbSamples = Math.round(((endMs - startMs) / 1000) * SAMPLE_RATE_HZ);

    return CutPhrase.create(
        SAMPLE_RATE_HZ,
        startMs,
        endMs,
        [new AudioSegment(startMs, endMs, 0, nbSamples, 0)],
        new Float32Array(nbSamples),
        endMs - startMs,
    );
};

const getBoundsOf = (phrases: readonly CutPhrase[]): string[] => phrases.map((phrase) => `${phrase.startMs}-${phrase.endMs}`);

const findAssertion = (assertions: readonly AssertionResult[], name: string): AssertionResult => {
    const assertion = assertions.find((candidate) => candidate.name === name);
    if (assertion == null) {
        throw new Error(`assertion ${name} missing`);
    }

    return assertion;
};

describe(VadChunkingDiagnosis, () => {
    let diagnosis: VadChunkingDiagnosis;

    beforeEach(() => {
        diagnosis = new VadChunkingDiagnosis(new PcmSampleConverter());
    });

    it('cuts identical phrase bounds from one continuous chunk and decrypted-size chunks', async () => {
        const pcm = makePcm(40 * WINDOW_SAMPLES);
        const continuous = await diagnosis.cutWithOneChunk(makeVad() as unknown as Vad, pcm);
        const chunked = await diagnosis.cutWithDecryptedChunks(makeVad() as unknown as Vad, pcm);

        expect(continuous.length).toBeGreaterThan(0);
        expect(getBoundsOf(continuous)).toEqual(getBoundsOf(chunked));

        const assertions = diagnosis.evaluate(continuous, chunked);
        expect(assertions.map((assertion) => assertion.isPassed)).toEqual([true, true]);
    });

    it('cuts identical phrase bounds when the stream ends on a partial segment', async () => {
        const pcm = makePcm(41 * WINDOW_SAMPLES + 100);
        const continuous = await diagnosis.cutWithOneChunk(makeVad() as unknown as Vad, pcm);
        const chunked = await diagnosis.cutWithDecryptedChunks(makeVad() as unknown as Vad, pcm);

        expect(getBoundsOf(continuous)).toEqual(getBoundsOf(chunked));
        expect(diagnosis.evaluate(continuous, chunked).every((assertion) => assertion.isPassed)).toBe(true);
    });

    it('passes the phrase count but fails the bounds when a boundary moves', () => {
        const assertions = diagnosis.evaluate([makePhrase(0, 1000), makePhrase(2000, 3000)], [
            makePhrase(0, 1000),
            makePhrase(2000, 3100),
        ]);

        expect(findAssertion(assertions, 'nbCutPhrases').isPassed).toBe(true);
        expect(findAssertion(assertions, 'cutPhraseBounds').isPassed).toBe(false);
        expect(findAssertion(assertions, 'cutPhraseBounds').detail).toContain('continuous [0-1000, 2000-3000]');
        expect(findAssertion(assertions, 'cutPhraseBounds').detail).toContain('chunked [0-1000, 2000-3100]');
    });

    it('fails the phrase count when a pass loses a phrase', () => {
        const assertions = diagnosis.evaluate([makePhrase(0, 1000)], [makePhrase(0, 1000), makePhrase(2000, 3000)]);

        expect(findAssertion(assertions, 'nbCutPhrases').isPassed).toBe(false);
        expect(findAssertion(assertions, 'cutPhraseBounds').isPassed).toBe(false);
    });
});
