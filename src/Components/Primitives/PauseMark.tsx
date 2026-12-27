import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    label: string;
    accessibilityLabel: string;
}

/** Inline silence marker inside a transcript turn: circled pause glyph followed by its duration. */
export function PauseMark({ label, accessibilityLabel }: Props): React.JSX.Element {
    return (
        <View style={STYLES.mark} accessible accessibilityLabel={accessibilityLabel}>
            <View style={STYLES.circle}>
                <View style={STYLES.bar} />
                <View style={STYLES.bar} />
            </View>
            <Text style={STYLES.label}>{label}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    bar: { width: 2.5, height: 8, borderRadius: 1, backgroundColor: PaperInk.CARD },
    circle: {
        width: 16,
        height: 16,
        borderRadius: 8,
        backgroundColor: PaperInk.TEXT_MUTED,
        flexDirection: 'row',
        gap: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: { fontSize: 11, fontWeight: '700', color: PaperInk.TEXT, fontVariant: ['tabular-nums'] },
    mark: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingLeft: 2,
        paddingRight: 7,
        paddingVertical: 1,
        borderRadius: 11,
        borderWidth: 1.5,
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.CARD,
        transform: [{ translateY: 3 }],
    },
});
