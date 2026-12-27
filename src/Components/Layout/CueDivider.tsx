import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Primitives/Text';
import Svg, { Circle } from 'react-native-svg';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    label: string;
    isNotable?: boolean;
    isOverlap?: boolean;
}

/** Hairline divider between two turns carrying a timing cue; ochre when the cue stands out. */
export function CueDivider({ label, isNotable = false, isOverlap = false }: Props): React.JSX.Element {
    const color = isNotable ? PaperInk.OCHRE_INK : PaperInk.TEXT_SOFT;
    const lineStyle = [STYLES.line, isNotable && STYLES.lineNotable];

    return (
        <View style={STYLES.row} accessibilityRole="text" accessibilityLabel={label}>
            <View style={lineStyle} />
            <View style={STYLES.content}>
                {isOverlap ? (
                    <Svg width={16} height={12} viewBox="0 0 16 12">
                        <Circle cx={5.5} cy={6} r={4.5} fill="none" stroke={color} strokeWidth={1.6} />
                        <Circle cx={10.5} cy={6} r={4.5} fill="none" stroke={color} strokeWidth={1.6} />
                    </Svg>
                ) : null}
                <Text style={[STYLES.label, { color }]}>{label}</Text>
            </View>
            <View style={lineStyle} />
        </View>
    );
}

const STYLES = StyleSheet.create({
    content: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    label: { fontSize: 11, fontWeight: '600', letterSpacing: 0.2 },
    line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: PaperInk.LINE },
    lineNotable: { backgroundColor: PaperInk.OCHRE_LINE, height: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
});
