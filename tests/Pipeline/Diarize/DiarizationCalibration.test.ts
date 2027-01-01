import { DiarizationCalibration } from '../../../src/Pipeline/Diarize/Value/DiarizationCalibration';

describe('DiarizationCalibration', () => {
    it('pins the naming floor and margin of the 03/12 mean-normed same-channel calibration', () => {
        const calibration = DiarizationCalibration.calibrated();

        expect(calibration.therapistNaming.floor).toBe(0.55);
        expect(calibration.therapistNaming.minMargin).toBe(0.1);
    });

    it('keeps the naming margin under the smallest measured genuine enrollment gap (0.213)', () => {
        const calibration = DiarizationCalibration.calibrated();

        expect(calibration.therapistNaming.minMargin).toBeLessThan(0.213);
    });

    it('pins the phrase confidence margin scale of the 04/12 uncertainty calibration', () => {
        const calibration = DiarizationCalibration.calibrated();

        expect(calibration.confidenceMarginScale).toBe(74);
    });

    it('clears the doubt mark at a Ward margin of 0.03 and keeps 0.02 in the gray band', () => {
        // sigmoid(74 × 0.03) ≈ 0.902, sigmoid(74 × 0.02) ≈ 0.815: the scale
        // places the confidence floor right at the 0.03 margin the autopsy
        // validated (fixtures-local/diarlab/uncertain_autopsy.py)
        const calibration = DiarizationCalibration.calibrated();
        const getConfidence = (margin: number) => 1 / (1 + Math.exp(-calibration.confidenceMarginScale * margin));

        expect(getConfidence(0.03)).toBeGreaterThanOrEqual(calibration.netMarginAbove);
        expect(getConfidence(0.02)).toBeLessThan(calibration.netMarginAbove);
    });
});
