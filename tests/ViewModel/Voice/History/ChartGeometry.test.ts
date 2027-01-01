import { ProsodyMeasureKind } from '@/Pipeline';
import { HabitRangeView } from '@/ViewModel/Voice/History/Value/HabitRangeView';
import { MeasureView } from '@/ViewModel/Voice/History/Value/MeasureView';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';
import { MeasuredEncounterView } from '@/ViewModel/Voice/History/Value/MeasuredEncounterView';
import { ChartGeometry } from '@/ViewModel/Voice/History/Value/ChartGeometry';

const pointOf = (value: number | null, isExcluded = false): MeasuredEncounterView =>
    new MeasuredEncounterView(
        'enc-1',
        '2 Sept.',
        value,
        value === null ? '—' : `${value}`,
        isExcluded ? VoiceHistoryTone.Excluded : VoiceHistoryTone.Usual,
        isExcluded ? 'Trop de bruit de fond' : null,
        false,
    );

const measureOf = (pointValues: readonly (number | null)[], habitLow: number | null, habitHigh: number | null) =>
    new MeasureView(
        ProsodyMeasureKind.MedianPitch,
        'Hauteur médiane',
        'La hauteur de sa voix.',
        pointValues.map((value) => pointOf(value)),
        new HabitRangeView(habitLow, habitHigh, null, 'comme d’habitude'),
        '',
        '',
    );

describe('ChartGeometry', () => {
    it('pads the scale around the values and the habit band', () => {
        const geometry = ChartGeometry.of(measureOf([154, 186], 150, 170));

        expect(geometry.min).toBeLessThan(150);
        expect(geometry.max).toBeGreaterThan(186);
        expect(geometry.axisValue).toBe(160);
    });

    it('falls back to a unit scale without any value or band', () => {
        const geometry = ChartGeometry.of(measureOf([], null, null));

        expect(geometry.min).toBe(0);
        expect(geometry.max).toBe(1);
        expect(geometry.axisValue).toBe(0.5);
    });

    it('spreads points across the usable width and centres a single point', () => {
        const geometry = ChartGeometry.of(measureOf([154], null, null));

        expect(geometry.getX(0, 1, 300)).toBe(150);
        expect(geometry.getX(0, 2, 300)).toBe(ChartGeometry.PADDING);
        expect(geometry.getX(1, 2, 300)).toBe(300 - ChartGeometry.PADDING);
    });

    it('takes a smaller padding for the small curves', () => {
        const geometry = ChartGeometry.of(measureOf([154, 186], null, null));

        expect(geometry.getX(0, 2, 104, 5)).toBe(5);
        expect(geometry.getX(1, 2, 104, 5)).toBe(99);
        expect(geometry.getY(geometry.max, 34, 5)).toBe(5);
        expect(geometry.getY(geometry.min, 34, 5)).toBe(29);
    });

    it('maps the scale bounds to the padded vertical frame', () => {
        const geometry = ChartGeometry.of(measureOf([154, 186], null, null));
        const top = geometry.getY(geometry.max, 150);
        const bottom = geometry.getY(geometry.min, 150);

        expect(top).toBe(ChartGeometry.PADDING);
        expect(bottom).toBe(150 - ChartGeometry.PADDING);
        expect(geometry.getY(154, 150)).toBeGreaterThan(geometry.getY(186, 150));
    });

    it('uses the middle of a partially bounded value set as the axis', () => {
        const geometry = ChartGeometry.of(
            new MeasureView(
                ProsodyMeasureKind.MedianPitch,
                'Hauteur médiane',
                'La hauteur de sa voix.',
                [new MeasuredEncounterView('enc-1', '2 Sept.', 154, '154 Hz', VoiceHistoryTone.Usual, null, false)],
                new HabitRangeView(140, 170, null, 'comme d’habitude'),
                '',
                '',
            ),
        );

        expect(geometry.axisValue).toBe(155);
    });
});
