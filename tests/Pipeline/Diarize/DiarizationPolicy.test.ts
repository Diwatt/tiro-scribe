import { DiarizationPolicy } from '../../../src/Pipeline/Diarize/DiarizationPolicy';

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
});
