import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    values: ReadonlyArray<number>;
    scaleMax: number;
    height: number;
    label: string;
    highlightBelow?: number;
}

/** Evenly spaced bars; bars under the threshold are drawn darker. */
export function BarChart({ values, scaleMax, height, label, highlightBelow }: Props): React.JSX.Element {
    return (
        <View style={[STYLES.row, { height }]} accessible accessibilityLabel={label}>
            {values.map((value, index) => (
                <View
                    // biome-ignore lint/suspicious/noArrayIndexKey: bars are positional slices of the encounter
                    key={index}
                    style={[
                        STYLES.bar,
                        { height: `${Math.min(1, value / (scaleMax || 1)) * 100}%` },
                        highlightBelow !== undefined && value < highlightBelow && STYLES.low,
                    ]}
                />
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    bar: { flex: 1, borderRadius: 4, backgroundColor: PaperInk.BRAND_MUTED },
    low: { backgroundColor: PaperInk.BRAND_INK },
    row: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
});
