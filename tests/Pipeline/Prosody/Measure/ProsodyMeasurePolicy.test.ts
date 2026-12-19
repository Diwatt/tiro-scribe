/**
 * ProsodyMeasurePolicy tests: the shipped defaults carry the prosody measure
 * thresholds (including the UI's 2 s long pause and the 200 ms real pause),
 * custom bounds are validated at construction so no incoherent range ever
 * reaches the analyzer.
 */

import { PipelineException } from '@/Exception';
import { ProsodyMeasurePolicy } from '@/Pipeline';

const policyWith = (overrides: Partial<Record<string, number>> = {}): ProsodyMeasurePolicy => {
    const defaults = ProsodyMeasurePolicy.default();

    return new ProsodyMeasurePolicy(
        overrides.longPauseMs ?? defaults.longPauseMs,
        overrides.maxPauseMs ?? defaults.maxPauseMs,
        overrides.minPauseMs ?? defaults.minPauseMs,
        overrides.minSpeakerConfidence ?? defaults.minSpeakerConfidence,
        overrides.minPitchHz ?? defaults.minPitchHz,
        overrides.maxPitchHz ?? defaults.maxPitchHz,
        overrides.minArticulationRate ?? defaults.minArticulationRate,
        overrides.maxArticulationRate ?? defaults.maxArticulationRate,
        overrides.minVoicedRatio ?? defaults.minVoicedRatio,
        overrides.minMeasuredTurnRatio ?? defaults.minMeasuredTurnRatio,
        overrides.minVoicedMs ?? defaults.minVoicedMs,
        overrides.pitchBinMs ?? defaults.pitchBinMs,
        overrides.articulationBinMs ?? defaults.articulationBinMs,
        overrides.minArticulationScaleMax ?? defaults.minArticulationScaleMax,
        overrides.articulationPadding ?? defaults.articulationPadding,
        defaults.trackPadding,
        overrides.minRegistryPhonationMs ?? defaults.minRegistryPhonationMs,
        overrides.fragmentedPauseRatio ?? defaults.fragmentedPauseRatio,
        overrides.activatedMinArticulationRate ?? defaults.activatedMinArticulationRate,
        overrides.activatedMinPitchVariabilitySt ?? defaults.activatedMinPitchVariabilitySt,
        overrides.slowMaxArticulationRate ?? defaults.slowMaxArticulationRate,
        overrides.slowMaxPitchVariabilitySt ?? defaults.slowMaxPitchVariabilitySt,
        overrides.slowMinPauseRatio ?? defaults.slowMinPauseRatio,
        overrides.lowVoiceRegularityDb ?? defaults.lowVoiceRegularityDb,
    );
};

describe('ProsodyMeasurePolicy', () => {
    it('ships the validated defaults', () => {
        const policy = ProsodyMeasurePolicy.default();

        expect(policy.longPauseMs).toBe(2_000);
        expect(policy.maxPauseMs).toBe(30_000);
        expect(policy.minPauseMs).toBe(200);
        expect(policy.minSpeakerConfidence).toBe(0.9);
        expect(policy.minPitchHz).toBe(50);
        expect(policy.maxPitchHz).toBe(450);
        expect(policy.minArticulationRate).toBe(1.5);
        expect(policy.maxArticulationRate).toBe(9);
        expect(policy.minVoicedRatio).toBe(0.4);
        expect(policy.minMeasuredTurnRatio).toBe(0.8);
        expect(policy.minVoicedMs).toBe(60_000);
        expect(policy.pitchBinMs).toBe(60_000);
        expect(policy.articulationBinMs).toBe(300_000);
        expect(policy.minArticulationScaleMax).toBe(8);
        expect(policy.articulationPadding).toBe(1);
        expect(policy.trackPadding).toBe(10);
        expect(policy.minRegistryPhonationMs).toBe(500);
        expect(policy.fragmentedPauseRatio).toBe(0.35);
        expect(policy.activatedMinArticulationRate).toBe(5.5);
        expect(policy.activatedMinPitchVariabilitySt).toBe(3.0);
        expect(policy.slowMaxArticulationRate).toBe(3.0);
        expect(policy.slowMaxPitchVariabilitySt).toBe(1.5);
        expect(policy.slowMinPauseRatio).toBe(0.2);
        expect(policy.lowVoiceRegularityDb).toBe(8.0);
    });

    it('rejects a non-positive voiced speech floor', () => {
        expect(() => policyWith({ minVoicedMs: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ minVoicedMs: 0 })).toThrow('voiced speech floor');
    });

    it('rejects a non-positive registry phonation floor', () => {
        expect(() => policyWith({ minRegistryPhonationMs: 0 })).toThrow(PipelineException);
        expect(() => policyWith({ minRegistryPhonationMs: 0 })).toThrow('registry phonation floor');
    });

    it('rejects registry pause ratios outside [0, 1]', () => {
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

        expect(policy.longPauseMs).toBe(1_500);
        expect(policy.minPitchHz).toBe(70);
        expect(policy.minArticulationRate).toBe(2);
        expect(policy.minVoicedMs).toBe(60_000);
        expect(policy.pitchBinMs).toBe(30_000);
    });
});
