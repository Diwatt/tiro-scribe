import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    groups: readonly string[];
}

/** The three visual groups of the recovery code, already split by the domain. */
export function KitCodeBoxes({ groups }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.boxes} accessible accessibilityLabel={LL.kitStep.codeLabel()}>
            {groups.map((group, index) => (
                <View key={`group-${String(index)}`} style={STYLES.box}>
                    <Text style={STYLES.boxText}>{group}</Text>
                </View>
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    box: {
        flex: 1,
        minHeight: 58,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: Metric.RADIUS_SMALL,
        borderWidth: 1,
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.CARD,
    },
    boxText: {
        fontSize: 20,
        fontWeight: '600',
        letterSpacing: 2,
        color: PaperInk.TEXT,
        fontVariant: ['tabular-nums'],
    },
    boxes: { flexDirection: 'row', gap: 8 },
});
