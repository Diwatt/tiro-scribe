import { Check, Minus } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { VoiceLevelView } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelView';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';

interface Props {
    reading: VoiceLevelView;
}

/** The reading title with its level icon, then the explanatory text. */
export function VoiceLevelIndicator({ reading }: Props): React.JSX.Element {
    const hasDot = reading.level === VoiceLevel.Weak || reading.level === VoiceLevel.Strong;

    return (
        <View style={STYLES.container}>
            {reading.hasTitle() ? (
                <View style={STYLES.titleRow} accessibilityRole="header">
                    {reading.level === VoiceLevel.Silence ? (
                        <Minus size={16} color={reading.color} strokeWidth={2.6} />
                    ) : null}
                    {reading.level === VoiceLevel.Ideal ? (
                        <Check size={16} color={reading.color} strokeWidth={2.6} />
                    ) : null}
                    {hasDot ? <View style={[STYLES.dot, { backgroundColor: reading.color }]} /> : null}
                    <Text style={STYLES.title}>{reading.title}</Text>
                </View>
            ) : null}
            <Text style={STYLES.text}>{reading.text}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    container: { alignItems: 'center', gap: 8, paddingHorizontal: 16 },
    dot: { width: 10, height: 10, borderRadius: 5 },
    text: {
        maxWidth: 280,
        textAlign: 'center',
        fontSize: 15,
        lineHeight: 21,
        color: PaperInk.NIGHT_TEXT_MUTED,
    },
    title: { fontSize: 17, fontWeight: '600', color: PaperInk.VOICE_TITLE },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
