import type React from 'react';
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';
import { ChartGeometry } from '@/ViewModel/Voice/History/Value/ChartGeometry';
import type { MeasureView } from '@/ViewModel/Voice/History/Value/MeasureView';
import type { MeasuredEncounterView } from '@/ViewModel/Voice/History/Value/MeasuredEncounterView';
import { VoiceHistoryDot } from './VoiceHistoryDot';

interface Props {
    measure: MeasureView;
    label: string;
    height?: number;
}

/** One measure over the patient's encounters: a habit band, one dot per
 * encounter (ochre out of habit, dashed when set aside) and a ring on the
 * current encounter. Fills the available width. */
export function VoiceHistoryChart({ measure, label, height = 150 }: Props): React.JSX.Element {
    const [width, setWidth] = useState(0);
    const geometry = ChartGeometry.of(measure);

    return (
        <View
            style={[STYLES.frame, { height }]}
            onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityLabel={label}
        >
            {width > 0 ? (
                <Svg width={width} height={height}>
                    {measure.habit.low !== null && measure.habit.high !== null ? (
                        <Rect
                            x={0}
                            y={geometry.getY(measure.habit.high, height)}
                            width={width}
                            height={Math.max(
                                2,
                                geometry.getY(measure.habit.low, height) - geometry.getY(measure.habit.high, height),
                            )}
                            fill={PaperInk.ACCENT_SOFT}
                        />
                    ) : null}
                    <Line
                        x1={ChartGeometry.PADDING}
                        y1={geometry.getY(geometry.axisValue, height)}
                        x2={width - ChartGeometry.PADDING}
                        y2={geometry.getY(geometry.axisValue, height)}
                        stroke={PaperInk.LINE}
                        strokeWidth={1}
                    />
                    {measure.points.map((point: MeasuredEncounterView, index: number) => (
                        <VoiceHistoryDot
                            key={point.encounterId}
                            point={point}
                            centerX={geometry.getX(index, measure.points.length, width)}
                            centerY={geometry.getY(point.value ?? geometry.axisValue, height)}
                        />
                    ))}
                </Svg>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    frame: { width: '100%' },
});
