import { DiarizationPolicy } from '../../../src/Pipeline/Diarize/Value/DiarizationPolicy';

describe('DiarizationPolicy', () => {
    it('pins the naming floor and margin of the 03/12 mean-normed same-channel calibration', () => {
        const policy = DiarizationPolicy.create();

        expect(policy.therapistNamingFloor).toBe(0.55);
        expect(policy.therapistNamingMargin).toBe(0.1);
    });

    it('keeps the naming margin under the smallest measured genuine enrollment gap (0.213)', () => {
        const policy = DiarizationPolicy.create();

        expect(policy.therapistNamingMargin).toBeLessThan(0.213);
    });

    it('pins the phrase confidence margin scale of the 04/12 uncertainty calibration', () => {
        const policy = DiarizationPolicy.create();

        expect(policy.confidenceMarginScale).toBe(74);
    });

    it('clears the doubt mark at a Ward margin of 0.03 and keeps 0.02 in the gray band', () => {
        // sigmoid(74 × 0.03) ≈ 0.902, sigmoid(74 × 0.02) ≈ 0.815: the scale
        // places the confidence floor right at the 0.03 margin the autopsy
        // validated (fixtures-local/diarlab/uncertain_autopsy.py)
        const policy = DiarizationPolicy.create();
        const getConfidenceOf = (margin: number) => 1 / (1 + Math.exp(-policy.confidenceMarginScale * margin));

        expect(getConfidenceOf(0.03)).toBeGreaterThanOrEqual(policy.netMarginAbove);
        expect(getConfidenceOf(0.02)).toBeLessThan(policy.netMarginAbove);
    });
});
