import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';

describe('VoiceLevelGeometry', () => {
    it('maps the dBFS formula from the design between its two bounds', () => {
        expect(VoiceLevelGeometry.getRatio(-100)).toBe(0);
        expect(VoiceLevelGeometry.getRatio(-55)).toBe(0);
        expect(VoiceLevelGeometry.getRatio(-4)).toBe(1);
        expect(VoiceLevelGeometry.getRatio(0)).toBe(1);
        expect(VoiceLevelGeometry.getRatio(-26)).toBeCloseTo(29 / 51);
    });

    it('rests at radius 92 and caps the target at 180 while the overshoot bound is 186', () => {
        expect(VoiceLevelGeometry.getRadius(-100)).toBe(92);
        expect(VoiceLevelGeometry.getRadiusOfRatio(0)).toBe(92);
        expect(VoiceLevelGeometry.getRadiusOfRatio(-1)).toBe(92);
        expect(VoiceLevelGeometry.getRadius(-26)).toBeCloseTo(142, 1);
        expect(VoiceLevelGeometry.getRadiusOfRatio(1)).toBe(180);
        expect(VoiceLevelGeometry.getRadiusOfRatio(2)).toBe(180);
        expect(VoiceLevelGeometry.MAX_RADIUS).toBe(186);
    });

    it('keeps the three scale radii and the reference frame from the design', () => {
        expect(VoiceLevelGeometry.WEAK_RADIUS).toBe(111);
        expect(VoiceLevelGeometry.IDEAL_RADIUS).toBe(142);
        expect(VoiceLevelGeometry.STRONG_RADIUS).toBe(176);
        expect(VoiceLevelGeometry.VIEW_SIZE).toBe(390);
        expect(VoiceLevelGeometry.CENTER).toBe(195);
    });
});
