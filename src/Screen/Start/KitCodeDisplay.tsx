import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    groups: readonly string[];
}

/** The three visual groups of the recovery code, already split by the domain; the group being typed is outlined. */
export function KitCodeDisplay({ groups }: Props): React.JSX.Element {
    const lastTypedIndex = groups.reduce((last, group, index) => (group === '' ? last : index), 0);

    return (
        <View style={STYLES.boxes} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {groups.map((group, index) => (
                <View key={`group-${String(index)}`} style={[STYLES.box, index === lastTypedIndex && STYLES.active]}>
                    <Text style={STYLES.boxText}>{group}</Text>
                </View>
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    active: { borderWidth: 2, borderColor: PaperInk.INK },
    box: {
        flex: 1,
        minHeight: 60,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 16,
        borderWidth: 1,
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.CARD,
    },
    boxText: {
        fontSize: 22,
        fontWeight: '500',
        letterSpacing: 2,
        color: PaperInk.TEXT,
        fontVariant: ['tabular-nums'],
    },
    boxes: { flexDirection: 'row', gap: 8 },
});
