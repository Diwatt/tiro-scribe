import type React from 'react';
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceHistoryChartGeometry } from '@/ViewModel/Voice/History/Value/VoiceHistoryChartGeometry';
import type { VoiceHistoryMeasureView } from '@/ViewModel/Voice/History/Value/VoiceHistoryMeasureView';
import type { VoiceHistoryPointView } from '@/ViewModel/Voice/History/Value/VoiceHistoryPointView';
import { VoiceHistoryDot } from './VoiceHistoryDot';

interface Props {
    measure: VoiceHistoryMeasureView;
    label: string;
    height?: number;
}

/** One measure over the patient's encounters: a habit band, one dot per
 * encounter (ochre out of habit, dashed when set aside) and a ring on the
 * current encounter. Fills the available width. */
export function VoiceHistoryChart({ measure, label, height = 150 }: Props): React.JSX.Element {
    const [width, setWidth] = useState(0);
    const geometry = VoiceHistoryChartGeometry.of(measure);

    return (
        <View
            style={[STYLES.frame, { height }]}
            onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityLabel={label}
        >
            {width > 0 ? (
                <Svg width={width} height={height}>
                    {measure.habitLow !== null && measure.habitHigh !== null ? (
                        <Rect
                            x={0}
                            y={geometry.getY(measure.habitHigh, height)}
                            width={width}
                            height={Math.max(
                                2,
                                geometry.getY(measure.habitLow, height) - geometry.getY(measure.habitHigh, height),
                            )}
                            fill={PaperInk.ACCENT_SOFT}
                        />
                    ) : null}
                    <Line
                        x1={VoiceHistoryChartGeometry.PADDING}
                        y1={geometry.getY(geometry.axisValue, height)}
                        x2={width - VoiceHistoryChartGeometry.PADDING}
                        y2={geometry.getY(geometry.axisValue, height)}
                        stroke={PaperInk.LINE}
                        strokeWidth={1}
                    />
                    {measure.points.map((point: VoiceHistoryPointView, index: number) => (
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
