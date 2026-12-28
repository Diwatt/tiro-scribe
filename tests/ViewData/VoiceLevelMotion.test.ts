import { VoiceLevelGeometry } from '@/ViewData/Recording/VoiceLevelGeometry';
import { VoiceLevelMotion } from '@/ViewData/Recording/VoiceLevelMotion';

describe('VoiceLevelMotion.getCombinedRatioOf', () => {
    it('keeps the phrase movement at a third and the syllable movement at two thirds', () => {
        expect(VoiceLevelMotion.getCombinedRatioOf(0.3, 0.9)).toBeCloseTo(0.1 + 0.6);
    });

    it('stays within zero and one', () => {
        expect(VoiceLevelMotion.getCombinedRatioOf(-1, -1)).toBe(0);
        expect(VoiceLevelMotion.getCombinedRatioOf(2, 2)).toBe(1);
    });
});

describe('VoiceLevelMotion.getSpringConfigOf', () => {
    it('rises fast with a slight overshoot and falls slowly, nearly damped', () => {
        expect(VoiceLevelMotion.getSpringConfigOf(true)).toEqual({ stiffness: 34 * 34, damping: 2 * 0.7 * 34 });
        expect(VoiceLevelMotion.getSpringConfigOf(false)).toEqual({ stiffness: 20 * 20, damping: 2 * 0.9 * 20 });
    });
});

describe('VoiceLevelMotion.getTargetRadiusOf', () => {
    it('follows the geometry ratio when motion is allowed', () => {
        expect(VoiceLevelMotion.getTargetRadiusOf(0.5, false)).toBe(
            VoiceLevelGeometry.getRadiusOfRatio(0.5),
        );
    });

    it('freezes the disc at rest when reduced motion is enabled', () => {
        expect(VoiceLevelMotion.getTargetRadiusOf(1, true)).toBe(VoiceLevelGeometry.REST_RADIUS);
        expect(VoiceLevelMotion.getTargetRadiusOf(0, true)).toBe(VoiceLevelGeometry.REST_RADIUS);
    });
});
