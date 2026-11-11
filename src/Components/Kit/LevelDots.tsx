import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    level: number;
}

/** Three dots giving the size of a deviation (distance to the usual range, in range widths). */
export function LevelDots({ level }: Props): React.JSX.Element {
    return (
        <View style={STYLES.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[1, 2, 3].map((step) => (
                <View key={step} style={[STYLES.dot, level >= step && STYLES.on]} />
            ))}
        </View>
    );
}

const STYLES = StyleSheet.create({
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: PaperInk.TRACK },
    on: { backgroundColor: PaperInk.OCHRE },
    row: { flexDirection: 'row', gap: 2 },
});
