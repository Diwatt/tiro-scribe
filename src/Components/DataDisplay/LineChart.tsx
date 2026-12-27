import type React from 'react';
import { useState } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    values: readonly number[];
    scaleMin: number;
    scaleMax: number;
    height: number;
    label: string;
    bandLows?: readonly number[];
    bandHighs?: readonly number[];
    color?: string;
    bandColor?: string;
    strokeWidth?: number;
}

/** Single-series line over the encounter, optionally on top of a low/high band. Fills the available width. */
export function LineChart(props: Props): React.JSX.Element {
    const [width, setWidth] = useState(0);
    const { values, scaleMin, scaleMax, height } = props;
    const span = scaleMax - scaleMin || 1;
    const step = values.length > 1 ? width / (values.length - 1) : 0;
    const x = (index: number): number => index * step;
    const y = (value: number): number => height - 4 - ((value - scaleMin) / span) * (height - 8);
    const line = values
        .map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`)
        .join(' ');
    const lows = props.bandLows ?? [];
    const highs = props.bandHighs ?? [];
    const hasBand = lows.length === values.length && highs.length === values.length && values.length > 1;
    const band = hasBand
        ? `${highs.map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(' ')} ${[
              ...lows,
          ]
              .reverse()
              .map((value, index) => `L${x(lows.length - 1 - index).toFixed(1)} ${y(value).toFixed(1)}`)
              .join(' ')} Z`
        : '';

    return (
        <View
            style={{ height }}
            onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
            accessible
            accessibilityLabel={props.label}
        >
            {width > 0 ? (
                <Svg width={width} height={height}>
                    {hasBand ? <Path d={band} fill={props.bandColor ?? PaperInk.BRAND_GROUND} /> : null}
                    <Path
                        d={line}
                        fill="none"
                        stroke={props.color ?? PaperInk.BRAND_INK}
                        strokeWidth={props.strokeWidth ?? 2}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                </Svg>
            ) : null}
        </View>
    );
}
