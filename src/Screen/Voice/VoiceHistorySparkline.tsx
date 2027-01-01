import type React from 'react';
import { Circle, Polyline, Rect, Svg } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';
import { ChartGeometry } from '@/ViewModel/Voice/History/Value/ChartGeometry';
import type { MeasureView } from '@/ViewModel/Voice/History/Value/MeasureView';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';

interface Props {
    measure: MeasureView;
    tone: VoiceHistoryTone;
}

/** The small curve of one aspect: the encounters that count, on the habit band once it exists, the last one marked. */
export function VoiceHistorySparkline({ measure, tone }: Props): React.JSX.Element | null {
    const points = measure.getComparablePoints();
    if (points.length === 0) {
        return null;
    }
    const width = 104;
    const height = 34;
    const padding = 5;
    const geometry = ChartGeometry.of(measure);
    const places = points.map((point, index) => ({
        encounterId: point.encounterId,
        x: geometry.getX(index, points.length, width, padding),
        y: geometry.getY(point.value ?? geometry.axisValue, height, padding),
    }));
    const last = places[places.length - 1];
    const quietColor = measure.hasHabit() ? PaperInk.CHEVRON_SOFT : PaperInk.LINE_BUTTON;
    const lineColor = tone === VoiceHistoryTone.Changed ? PaperInk.OCHRE : quietColor;
    const strongColor = tone === VoiceHistoryTone.Different ? PaperInk.INK : PaperInk.CHEVRON_SOFT;
    const bandTop = measure.habit.high === null ? 0 : geometry.getY(measure.habit.high, height, padding);
    const bandBottom = measure.habit.low === null ? 0 : geometry.getY(measure.habit.low, height, padding);

    return (
        <Svg width={width} height={height}>
            {measure.hasHabit() ? (
                <Rect
                    x={0}
                    y={bandTop}
                    width={width}
                    height={Math.max(2, bandBottom - bandTop)}
                    rx={4}
                    fill={PaperInk.CHIP}
                />
            ) : null}
            <Polyline
                points={places.map((place) => `${place.x},${place.y}`).join(' ')}
                fill="none"
                stroke={lineColor}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            {measure.hasHabit()
                ? null
                : places
                      .slice(0, -1)
                      .map((place) => (
                          <Circle
                              key={place.encounterId}
                              cx={place.x}
                              cy={place.y}
                              r={2.5}
                              fill={PaperInk.VOICE_EARLIER}
                          />
                      ))}
            {last === undefined ? null : (
                <Circle
                    cx={last.x}
                    cy={last.y}
                    r={3.5}
                    fill={tone === VoiceHistoryTone.Changed ? PaperInk.OCHRE : strongColor}
                />
            )}
        </Svg>
    );
}
