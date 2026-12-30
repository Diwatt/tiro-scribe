import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';
import { VoiceLevelMotion } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelMotion';

describe('VoiceLevelMotion.getCombinedRatio', () => {
    it('keeps the phrase movement at a third and the syllable movement at two thirds', () => {
        expect(VoiceLevelMotion.getCombinedRatio(0.3, 0.9)).toBeCloseTo(0.1 + 0.6);
    });

    it('stays within zero and one', () => {
        expect(VoiceLevelMotion.getCombinedRatio(-1, -1)).toBe(0);
        expect(VoiceLevelMotion.getCombinedRatio(2, 2)).toBe(1);
    });
});

describe('VoiceLevelMotion.getSpringConfig', () => {
    it('rises fast with a slight overshoot and falls slowly, nearly damped', () => {
        expect(VoiceLevelMotion.getSpringConfig(true)).toEqual({ stiffness: 34 * 34, damping: 2 * 0.7 * 34 });
        expect(VoiceLevelMotion.getSpringConfig(false)).toEqual({ stiffness: 20 * 20, damping: 2 * 0.9 * 20 });
    });
});

describe('VoiceLevelMotion.getTargetRadius', () => {
    it('follows the geometry ratio when motion is allowed', () => {
        expect(VoiceLevelMotion.getTargetRadius(0.5, false)).toBe(
            VoiceLevelGeometry.getRadiusOfRatio(0.5),
        );
    });

    it('freezes the disc at rest when reduced motion is enabled', () => {
        expect(VoiceLevelMotion.getTargetRadius(1, true)).toBe(VoiceLevelGeometry.REST_RADIUS);
        expect(VoiceLevelMotion.getTargetRadius(0, true)).toBe(VoiceLevelGeometry.REST_RADIUS);
    });
});
