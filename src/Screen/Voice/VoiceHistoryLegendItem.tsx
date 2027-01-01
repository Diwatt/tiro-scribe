import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { PointTone } from '@/ViewModel/Voice/History/Value/PointTone';

interface Props {
    label: string;
    /** Null for the ring around the current encounter. */
    tone: PointTone | null;
}

/** One legend dot and its wording. */
export function VoiceHistoryLegendItem({ label, tone }: Props): React.JSX.Element {
    return (
        <View style={STYLES.item}>
            <View
                style={[
                    STYLES.dot,
                    tone === PointTone.Usual && STYLES.usual,
                    tone === PointTone.Different && STYLES.different,
                    tone === PointTone.Changed && STYLES.changed,
                    tone === PointTone.Excluded && STYLES.excluded,
                    tone === null && STYLES.current,
                ]}
            />
            <Text style={STYLES.label}>{label}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    changed: { backgroundColor: PaperInk.OCHRE },
    current: { borderWidth: 1.4, borderColor: PaperInk.INK },
    different: { backgroundColor: PaperInk.INK },
    dot: { width: 10, height: 10, borderRadius: 5 },
    excluded: { borderWidth: 1.2, borderStyle: 'dashed', borderColor: PaperInk.CHEVRON_SOFT },
    item: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    label: { fontSize: 12, color: PaperInk.TEXT_MUTED },
    usual: { backgroundColor: PaperInk.VOICE_EARLIER },
});
