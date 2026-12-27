import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceHistoryLegendKind } from './VoiceHistoryLegendKind';

interface Props {
    label: string;
    kind: VoiceHistoryLegendKind;
}

/** One legend dot and its wording. */
export function VoiceHistoryLegendItem({ label, kind }: Props): React.JSX.Element {
    return (
        <View style={STYLES.item}>
            <View
                style={[
                    STYLES.dot,
                    kind === VoiceHistoryLegendKind.Usual && STYLES.usual,
                    kind === VoiceHistoryLegendKind.Changed && STYLES.changed,
                    kind === VoiceHistoryLegendKind.Excluded && STYLES.excluded,
                    kind === VoiceHistoryLegendKind.Current && STYLES.current,
                ]}
            />
            <Text style={STYLES.label}>{label}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    changed: { backgroundColor: PaperInk.OCHRE },
    current: { backgroundColor: 'transparent', borderWidth: 1.4, borderColor: PaperInk.INK },
    dot: { width: 10, height: 10, borderRadius: 5 },
    excluded: {
        backgroundColor: 'transparent',
        borderWidth: 1.2,
        borderStyle: 'dashed',
        borderColor: PaperInk.LINE_STRONG,
    },
    item: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    label: { fontSize: 12, color: PaperInk.TEXT_MUTED },
    usual: { backgroundColor: PaperInk.LINE_STRONG },
});
