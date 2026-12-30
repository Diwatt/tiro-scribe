import { ProsodyMeasureKind } from '@/Pipeline';
import { VoiceHistoryMeasureView } from '@/ViewModel/Voice/History/Value/VoiceHistoryMeasureView';
import { VoiceHistoryPointView } from '@/ViewModel/Voice/History/Value/VoiceHistoryPointView';
import { VoiceHistoryChartGeometry } from '@/ViewModel/Voice/History/Value/VoiceHistoryChartGeometry';

const pointOf = (value: number | null, isExcluded = false): VoiceHistoryPointView =>
    new VoiceHistoryPointView(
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
    new VoiceHistoryMeasureView(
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

        expect(geometry.getX(0, 1, 300)).toBe(150);
        expect(geometry.getX(0, 2, 300)).toBe(VoiceHistoryChartGeometry.PADDING);
        expect(geometry.getX(1, 2, 300)).toBe(300 - VoiceHistoryChartGeometry.PADDING);
    });

    it('maps the scale bounds to the padded vertical frame', () => {
        const geometry = VoiceHistoryChartGeometry.of(measureOf([154, 186], null, null));
        const top = geometry.getY(geometry.max, 150);
        const bottom = geometry.getY(geometry.min, 150);

        expect(top).toBe(VoiceHistoryChartGeometry.PADDING);
        expect(bottom).toBe(150 - VoiceHistoryChartGeometry.PADDING);
        expect(geometry.getY(154, 150)).toBeGreaterThan(geometry.getY(186, 150));
    });

    it('uses the middle of a partially bounded value set as the axis', () => {
        const geometry = VoiceHistoryChartGeometry.of(
            new VoiceHistoryMeasureView(
                ProsodyMeasureKind.MedianPitch,
                'Hauteur médiane',
                'Hz',
                [new VoiceHistoryPointView('enc-1', '2 Sept.', 154, '154 Hz', false, false, null, false)],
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
