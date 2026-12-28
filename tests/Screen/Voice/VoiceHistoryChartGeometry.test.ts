import { ProsodyMeasureKind } from '@/Pipeline';
import { VoiceHistoryMeasureFormatter } from '@/ViewData/Voice/VoiceHistoryMeasureFormatter';
import { VoiceHistoryPointFormatter } from '@/ViewData/Voice/VoiceHistoryPointFormatter';
import { VoiceHistoryChartGeometry } from '@/Screen/Voice/VoiceHistoryChartGeometry';

const pointOf = (value: number | null, isExcluded = false): VoiceHistoryPointFormatter =>
    new VoiceHistoryPointFormatter(
        'enc-1',
        '2 Sept.',
        value,
        value === null ? '—' : `${value}`,
        false,
        isExcluded,
        isExcluded ? 'Trop de bruit de fond' : null,
        false,
    );

const measureOf = (pointValues: readonly (number | null)[], habitLow: number | null, habitHigh: number | null) =>
    new VoiceHistoryMeasureFormatter(
        ProsodyMeasureKind.MedianPitch,
        'Hauteur médiane',
        'Hz',
        pointValues.map((value) => pointOf(value)),
        habitLow,
        habitHigh,
        null,
        '—',
        '',
        '',
    );

describe('VoiceHistoryChartGeometry', () => {
    it('pads the scale around the values and the habit band', () => {
        const geometry = VoiceHistoryChartGeometry.of(measureOf([154, 186], 150, 170));

        expect(geometry.min).toBeLessThan(150);
        expect(geometry.max).toBeGreaterThan(186);
        expect(geometry.axisValue).toBe(160);
    });

    it('falls back to a unit scale without any value or band', () => {
        const geometry = VoiceHistoryChartGeometry.of(measureOf([], null, null));

        expect(geometry.min).toBe(0);
        expect(geometry.max).toBe(1);
        expect(geometry.axisValue).toBe(0.5);
    });

    it('spreads points across the usable width and centres a single point', () => {
        const geometry = VoiceHistoryChartGeometry.of(measureOf([154], null, null));

        expect(geometry.getXOf(0, 1, 300)).toBe(150);
        expect(geometry.getXOf(0, 2, 300)).toBe(VoiceHistoryChartGeometry.PADDING);
        expect(geometry.getXOf(1, 2, 300)).toBe(300 - VoiceHistoryChartGeometry.PADDING);
    });

    it('maps the scale bounds to the padded vertical frame', () => {
        const geometry = VoiceHistoryChartGeometry.of(measureOf([154, 186], null, null));
        const top = geometry.getYOf(geometry.max, 150);
        const bottom = geometry.getYOf(geometry.min, 150);

        expect(top).toBe(VoiceHistoryChartGeometry.PADDING);
        expect(bottom).toBe(150 - VoiceHistoryChartGeometry.PADDING);
        expect(geometry.getYOf(154, 150)).toBeGreaterThan(geometry.getYOf(186, 150));
    });

    it('uses the middle of a partially bounded value set as the axis', () => {
        const geometry = VoiceHistoryChartGeometry.of(
            new VoiceHistoryMeasureFormatter(
                ProsodyMeasureKind.MedianPitch,
                'Hauteur médiane',
                'Hz',
                [new VoiceHistoryPointFormatter('enc-1', '2 Sept.', 154, '154 Hz', false, false, null, false)],
                140,
                170,
                null,
                '154 Hz',
                '',
                '',
            ),
        );

        expect(geometry.axisValue).toBe(155);
    });
});
