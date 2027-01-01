/**
 * SpeechTurnProsody tests: the value converts its measured prosody groups into
 * the entity measure shape without sharing the histogram array.
 */

import { PitchEstimate } from '@/InferenceModel/Pitch';
import {
    IntensitySummary,
    PitchHistogram,
    PitchSummary,
    SpeechRateSummary,
    SpeechTurnProsody,
} from '@/Pipeline';

const prosodyOf = (highFrequencyEnergyRatioDb: number | null, voicePeriodicityDb: number | null): SpeechTurnProsody =>
    new SpeechTurnProsody(
        new PitchSummary(15, 0.6, 185, 1.8),
        new IntensitySummary(15, -26.3, 2.2),
        new SpeechRateSummary(24, 144),
        new PitchHistogram([1, 2, 3]),
        17,
        highFrequencyEnergyRatioDb,
        voicePeriodicityDb,
    );

describe('SpeechTurnProsody', () => {
    it('builds every summary from the raw estimates, levels and words', () => {
        const estimates = [new PitchEstimate(200, 0.9), new PitchEstimate(0, 0)];

        const prosody = SpeechTurnProsody.create(estimates, [-30, -30], 12, 6_000, 17, -12.5, 8.2);

        expect(prosody.pitch.nbFrames).toBe(2);
        expect(prosody.pitch.voicedRatio).toBe(0.5);
        expect(prosody.pitch.medianHz).toBeCloseTo(200, 6);
        expect(prosody.pitch.dispersionSemitones).toBe(0);
        expect(prosody.intensity.nbFrames).toBe(2);
        expect(prosody.intensity.averageDbfs).toBe(-30);
        expect(prosody.intensity.dispersionDb).toBe(0);
        expect(prosody.speechRate.nbWords).toBe(12);
        expect(prosody.speechRate.wordsPerMinute).toBe(120);
        expect(prosody.pitchHistogram.getTotalFrames()).toBe(1);
        expect(prosody.nbSyllables).toBe(17);
        expect(prosody.highFrequencyEnergyRatioDb).toBe(-12.5);
        expect(prosody.voicePeriodicityDb).toBe(8.2);
    });

    it('maps every measured group into the entity measure and copies the histogram', () => {
        const prosody = prosodyOf(-12.5, 8.2);

        const measure = prosody.getTurnProsodyMeasure();

        expect(measure.coverage.nbFrames).toBe(15);
        expect(measure.coverage.voicedRatio).toBe(0.6);
        expect(measure.pitch.medianHz).toBe(185);
        expect(measure.pitch.dispersionSemitones).toBe(1.8);
        expect(measure.intensity.averageDbfs).toBe(-26.3);
        expect(measure.intensity.dispersionDb).toBe(2.2);
        expect(measure.speechRate.wordsPerMinute).toBe(144);
        expect(measure.speechRate.nbSyllables).toBe(17);
        expect(measure.pitch.histogram).toEqual([1, 2, 3]);
        expect(measure.pitch.histogram).not.toBe(prosody.pitchHistogram.counts);
        expect(measure.voiceQuality.highFrequencyEnergyRatioDb).toBe(-12.5);
        expect(measure.voiceQuality.voicePeriodicityDb).toBe(8.2);
    });

    it('keeps the absent ratios null', () => {
        const measure = prosodyOf(null, null).getTurnProsodyMeasure();

        expect(measure.voiceQuality.highFrequencyEnergyRatioDb).toBeNull();
        expect(measure.voiceQuality.voicePeriodicityDb).toBeNull();
    });
});
