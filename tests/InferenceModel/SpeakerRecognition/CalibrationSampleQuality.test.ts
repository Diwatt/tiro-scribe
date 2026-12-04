/**
 * CalibrationSampleQuality tests: the quality control reads the decoded PCM
 * without any model - silence, too little speech and clipping block the
 * sample, a speech-level capture passes.
 */

import { VoiceCalibrationIssue } from '@/Exception';
import { CalibrationSampleQuality } from '@/InferenceModel/SpeakerRecognition/CalibrationSampleQuality';
import { ReferenceDistance } from '@/InferenceModel/SpeakerRecognition/ReferenceDistance';

const WINDOW_MS = CalibrationSampleQuality.WINDOW_MS;
const SAMPLES_PER_MS = 16;
const NB_SAMPLES_OF = (durationMs: number): number => durationMs * SAMPLES_PER_MS;

/** A constant block at `amplitude` (its RMS), silence when amplitude is 0. */
const makeSample = (durationMs: number, amplitude: number): Float32Array =>
    new Float32Array(NB_SAMPLES_OF(durationMs)).fill(amplitude);

/** One voiced block inside an otherwise silent sample. */
const makeSampleWithSpeech = (durationMs: number, voicedFromMs: number, voicedToMs: number): Float32Array => {
    const pcm = makeSample(durationMs, 0);
    pcm.fill(0.1, NB_SAMPLES_OF(voicedFromMs), NB_SAMPLES_OF(voicedToMs));

    return pcm;
};

describe('CalibrationSampleQuality', () => {
    it('measures the voiced time of a speech-level sample', () => {
        const quality = CalibrationSampleQuality.of(makeSampleWithSpeech(8000, 960, 5040));

        expect(quality.nbWindows).toBe(Math.floor(8000 / WINDOW_MS));
        expect(quality.voicedMs).toBe(5040 - 960);
        expect(quality.saturationRatio).toBe(0);
    });

    it('rejects a fully silent sample', () => {
        const quality = CalibrationSampleQuality.of(makeSample(8000, 0));

        expect(quality.getBlockingIssue()).toBe(VoiceCalibrationIssue.SilentSample);
    });

    it('rejects an empty sample', () => {
        const quality = CalibrationSampleQuality.of(new Float32Array(0));

        expect(quality.getBlockingIssue()).toBe(VoiceCalibrationIssue.SilentSample);
    });

    it('rejects a sample with too little speech', () => {
        const quality = CalibrationSampleQuality.of(makeSampleWithSpeech(8000, 0, 1000));

        expect(quality.voicedMs).toBeLessThan(CalibrationSampleQuality.MIN_SPEECH_MS);
        expect(quality.getBlockingIssue()).toBe(VoiceCalibrationIssue.SpeechTooShort);
    });

    it('rejects a clipping sample before its speech duration', () => {
        const quality = CalibrationSampleQuality.of(makeSample(8000, 1));

        expect(quality.saturationRatio).toBe(1);
        expect(quality.getBlockingIssue()).toBe(VoiceCalibrationIssue.SaturatedSample);
    });

    it('accepts a sample that carries enough unclipped speech', () => {
        const quality = CalibrationSampleQuality.of(makeSampleWithSpeech(8000, 500, 4500));

        expect(quality.getBlockingIssue()).toBeNull();
    });

    it('reads the far floor below the close floor for a same-capture RMS between the two', () => {
        // 0.004 RMS: voiced at the far floor (0.002), below the close floor (0.006)
        const inBetweenCapture = makeSample(8000, 0.004);
        const close = CalibrationSampleQuality.of(inBetweenCapture, ReferenceDistance.Close);
        const far = CalibrationSampleQuality.of(inBetweenCapture, ReferenceDistance.Far);

        expect(close.voicedMs).toBe(0);
        expect(close.getBlockingIssue()).toBe(VoiceCalibrationIssue.SilentSample);
        expect(far.getBlockingIssue()).toBeNull();
    });

    it('ignores the trailing partial window', () => {
        const quality = CalibrationSampleQuality.of(makeSample(8005, 0.1));

        expect(quality.nbWindows).toBe(Math.floor(8005 / WINDOW_MS));
        expect(quality.voicedMs).toBe(Math.floor(8005 / WINDOW_MS) * WINDOW_MS);
    });
});
