import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';

interface Props {
    label: string;
    /** Null for the ring around the current encounter. */
    tone: VoiceHistoryTone | null;
}

/** One legend dot and its wording. */
export function VoiceHistoryLegendItem({ label, tone }: Props): React.JSX.Element {
    return (
        <View style={STYLES.item}>
            <View
                style={[
                    STYLES.dot,
                    tone === VoiceHistoryTone.Usual && STYLES.usual,
                    tone === VoiceHistoryTone.Different && STYLES.different,
                    tone === VoiceHistoryTone.Changed && STYLES.changed,
                    tone === VoiceHistoryTone.Excluded && STYLES.excluded,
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
