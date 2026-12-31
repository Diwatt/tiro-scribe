import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    title: string;
    detail: string | null;
}

/** The counts of one reading of the results, with the dates they span. */
export function PatientResultHeading({ title, detail }: Props): React.JSX.Element {
    return (
        <View style={STYLES.heading}>
            <Text style={STYLES.title} accessibilityRole="header">
                {title}
            </Text>
            {detail === null ? null : <Text style={STYLES.detail}>{detail}</Text>}
        </View>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    heading: { gap: 2, paddingHorizontal: 4 },
    title: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: PaperInk.TEXT },
});
