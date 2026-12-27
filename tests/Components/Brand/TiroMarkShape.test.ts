import { TiroMarkShape } from '@/Components/Brand/TiroMarkShape';

describe('TiroMarkShape', () => {
    it('compensates the feather scale in stroke widths', () => {
        expect(TiroMarkShape.strokeWidth(2.48, 64)).toBeCloseTo(4);
    });

    it('thickens feather strokes below 32 points', () => {
        expect(TiroMarkShape.strokeWidth(2.48, 24)).toBeCloseTo(5.2);
    });

    it('keeps the trace bars at their base width from 32 points', () => {
        expect(TiroMarkShape.barWidth(32)).toBeCloseTo(2.6);
    });

    it('thickens the trace bars below 32 points', () => {
        expect(TiroMarkShape.barWidth(24)).toBeCloseTo(3.38);
    });

    it('places the feather so its nib starts the trace', () => {
        expect(TiroMarkShape.transform()).toBe('translate(17.26 40.96) rotate(40) scale(0.62)');
    });

    it('ends the trace in dots placed after the last bar', () => {
        const startX = (path: string) => Number(path.slice(1).split(' ')[0]);
        const lastBarX = startX(TiroMarkShape.BARS[TiroMarkShape.BARS.length - 1]);
        expect(TiroMarkShape.DOTS.every((dot) => startX(dot) > lastBarX)).toBe(true);
    });
});
