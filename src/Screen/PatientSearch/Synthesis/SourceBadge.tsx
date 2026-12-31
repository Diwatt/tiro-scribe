import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    number: number;
}

/** The number that ties a sentence to its source. */
export function SourceBadge({ number }: Props): React.JSX.Element {
    return (
        <View style={STYLES.badge}>
            <Text style={STYLES.number}>{number}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    badge: {
        minWidth: 20,
        height: 20,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: PaperInk.CARD,
    },
    number: { fontSize: 12, fontWeight: '600', color: PaperInk.TEXT },
});
