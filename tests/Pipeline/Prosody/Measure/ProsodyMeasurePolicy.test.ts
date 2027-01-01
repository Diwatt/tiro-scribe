/**
 * ProsodyMeasurePolicy tests: the shipped defaults carry the prosody measure
 * thresholds (including the UI's 2 s long pause and the 200 ms real pause),
 * custom bounds are validated at construction so no incoherent range ever
 * reaches the analyzer.
 */

import { PipelineException } from '@/Exception';
import {
    CoverageFloor,
    CurveResolution,
    PauseThreshold,
    PhysiologicalBound,
    ProsodyMeasurePolicy,
    RegisterThreshold,
} from '@/Pipeline';

const policyWith = (overrides: Partial<Record<string, number>> = {}): ProsodyMeasurePolicy => {
    const defaults = ProsodyMeasurePolicy.default();
    const pause = defaults.pauseThreshold;
    const bound = defaults.physiologicalBound;
    const floor = defaults.coverageFloor;
    const resolution = defaults.curveResolution;
    const register = defaults.registerThreshold;

    return new ProsodyMeasurePolicy(
        new PauseThreshold(
            overrides.longPauseMs ?? pause.longPauseMs,
            overrides.maxPauseMs ?? pause.maxPauseMs,
            overrides.minPauseMs ?? pause.minPauseMs,
        ),
        new PhysiologicalBound(
            overrides.minPitchHz ?? bound.minPitchHz,
            overrides.maxPitchHz ?? bound.maxPitchHz,
            overrides.minArticulationRate ?? bound.minArticulationRate,
            overrides.maxArticulationRate ?? bound.maxArticulationRate,
        ),
        new CoverageFloor(
            overrides.minSpeakerConfidence ?? floor.minSpeakerConfidence,
            overrides.minVoicedRatio ?? floor.minVoicedRatio,
            overrides.minMeasuredTurnRatio ?? floor.minMeasuredTurnRatio,
            overrides.minVoicedMs ?? floor.minVoicedMs,
        ),
        new CurveResolution(
            overrides.pitchBinMs ?? resolution.pitchBinMs,
            overrides.articulationBinMs ?? resolution.articulationBinMs,
            overrides.minArticulationScaleMax ?? resolution.minArticulationScaleMax,
            overrides.articulationPadding ?? resolution.articulationPadding,
            resolution.trackPadding,
        ),
        new RegisterThreshold(
            overrides.minRegisterPhonationMs ?? register.minRegisterPhonationMs,
            overrides.fragmentedPauseRatio ?? register.fragmentedPauseRatio,
            overrides.activatedMinArticulationRate ?? register.activatedMinArticulationRate,
            overrides.activatedMinPitchVariabilitySt ?? register.activatedMinPitchVariabilitySt,
            overrides.slowMaxArticulationRate ?? register.slowMaxArticulationRate,
            overrides.slowMaxPitchVariabilitySt ?? register.slowMaxPitchVariabilitySt,
            overrides.slowMinPauseRatio ?? register.slowMinPauseRatio,
        ),
        overrides.lowVoiceRegularityDb ?? defaults.lowVoiceRegularityDb,
    );
};

describe('ProsodyMeasurePolicy', () => {
    it('ships the validated defaults', () => {
        const policy = ProsodyMeasurePolicy.default();

        expect(policy.pauseThreshold.longPauseMs).toBe(2_000);
        expect(policy.pauseThreshold.maxPauseMs).toBe(30_000);
        expect(policy.pauseThreshold.minPauseMs).toBe(200);
        expect(policy.coverageFloor.minSpeakerConfidence).toBe(0.9);
        expect(policy.physiologicalBound.minPitchHz).toBe(50);
        expect(policy.physiologicalBound.maxPitchHz).toBe(450);
        expect(policy.physiologicalBound.minArticulationRate).toBe(1.5);
        expect(policy.physiologicalBound.maxArticulationRate).toBe(9);
        expect(policy.coverageFloor.minVoicedRatio).toBe(0.4);
        expect(policy.coverageFloor.minMeasuredTurnRatio).toBe(0.8);
        expect(policy.coverageFloor.minVoicedMs).toBe(60_000);
        expect(policy.curveResolution.pitchBinMs).toBe(60_000);
        expect(policy.curveResolution.articulationBinMs).toBe(300_000);
        expect(policy.curveResolution.minArticulationScaleMax).toBe(8);
        expect(policy.curveResolution.articulationPadding).toBe(1);
        expect(policy.curveResolution.trackPadding).toBe(10);
        expect(policy.registerThreshold.minRegisterPhonationMs).toBe(500);
        expect(policy.registerThreshold.fragmentedPauseRatio).toBe(0.35);
        expect(policy.registerThreshold.activatedMinArticulationRate).toBe(5.5);
        expect(policy.registerThreshold.activatedMinPitchVariabilitySt).toBe(3.0);
        expect(policy.registerThreshold.slowMaxArticulationRate).toBe(3.0);
        expect(policy.registerThreshold.slowMaxPitchVariabilitySt).toBe(1.5);
        expect(policy.registerThreshold.slowMinPauseRatio).toBe(0.2);
        expect(policy.lowVoiceRegularityDb).toBe(8.0);
    });

    it('rejects a non-positive voiced speech floor', () => {
        expect(() => policyWith({ minVoicedMs: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ minVoicedMs: 0 })).toThrow('voiced speech floor');
    });

    it('rejects a non-positive register phonation floor', () => {
        expect(() => policyWith({ minRegisterPhonationMs: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ minRegisterPhonationMs: 0 })).toThrow('register phonation floor');
    });

    it('rejects register pause ratios outside [0, 1]', () => {
        expect(() => policyWith({ fragmentedPauseRatio: -0.1 })).toThrow(PipelineException);
        expect(() => policyWith({ fragmentedPauseRatio: -0.1 })).toThrow('pause ratios');
        expect(() => policyWith({ slowMinPauseRatio: 1.1 })).toThrow(PipelineException);
    });

    it('rejects a long pause at or above the maximum pause', () => {
        expect(() => policyWith({ longPauseMs: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ longPauseMs: 30_000 })).toThrow('long pause');
    });

    it('rejects a negative or too long minimum pause', () => {
        expect(() => policyWith({ minPauseMs: -1 })).toThrow(PipelineException);
        expect(() => policyWith({ minPauseMs: 2_000 })).toThrow('minimum pause');
    });

    it('rejects a speaker confidence floor outside (0, 1]', () => {
        expect(() => policyWith({ minSpeakerConfidence: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ minSpeakerConfidence: 1.1 })).toThrow('speaker confidence');
    });

    it('rejects a pitch bound not below its maximum', () => {
        expect(() => policyWith({ minPitchHz: 450 })).toThrow(PipelineException);
        expect(() => policyWith({ minPitchHz: 0 })).toThrow('pitch bound');
    });

    it('rejects an articulation rate bound not below its maximum', () => {
        expect(() => policyWith({ minArticulationRate: 9 })).toThrow(PipelineException);
        expect(() => policyWith({ minArticulationRate: 0 })).toThrow('articulation rate bound');
    });

    it('rejects a non-positive bin size', () => {
        expect(() => policyWith({ pitchBinMs: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ articulationBinMs: 0 })).toThrow('bin sizes');
    });

    it('checks the bounds and the pause lengths against the thresholds', () => {
        const policy = ProsodyMeasurePolicy.default();

        expect(policy.isPitchInBounds(50)).toBe(true);
        expect(policy.isPitchInBounds(450)).toBe(true);
        expect(policy.isPitchInBounds(49)).toBe(false);
        expect(policy.isArticulationInBounds(1.5)).toBe(true);
        expect(policy.isArticulationInBounds(9)).toBe(true);
        expect(policy.isArticulationInBounds(9.1)).toBe(false);
        expect(policy.isRealPause(200)).toBe(false);
        expect(policy.isRealPause(201)).toBe(true);
        expect(policy.isRealPause(30_000)).toBe(true);
        expect(policy.isRealPause(30_001)).toBe(false);
        expect(policy.isLongPause(2_000)).toBe(false);
        expect(policy.isLongPause(2_001)).toBe(true);
        expect(policy.isLongPause(30_000)).toBe(true);
        expect(policy.isPauseOutOfBounds(30_000)).toBe(false);
        expect(policy.isPauseOutOfBounds(30_001)).toBe(true);
    });

    it('accepts custom coherent bounds', () => {
        const policy = policyWith({ longPauseMs: 1_500, minPitchHz: 70, minArticulationRate: 2, pitchBinMs: 30_000 });

        expect(policy.pauseThreshold.longPauseMs).toBe(1_500);
        expect(policy.physiologicalBound.minPitchHz).toBe(70);
        expect(policy.physiologicalBound.minArticulationRate).toBe(2);
        expect(policy.coverageFloor.minVoicedMs).toBe(60_000);
        expect(policy.curveResolution.pitchBinMs).toBe(30_000);
    });
});
