import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import type { AspectView } from '@/ViewModel/Voice/History/Value/AspectView';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';
import { VoiceHistorySparkline } from './VoiceHistorySparkline';

interface Props {
    aspect: AspectView;
    onPress?: () => void;
}

/** One aspect of the voice: its name, its state in words, its figures when it stands out, and its small curve. */
export function VoiceAspectSummary({ aspect, onPress }: Props): React.JSX.Element {
    return (
        <Pressable
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
            onPress={onPress}
            accessibilityRole="button"
        >
            <View style={STYLES.texts}>
                <Text style={STYLES.name}>{aspect.name}</Text>
                <Text
                    style={[
                        STYLES.status,
                        aspect.tone === VoiceHistoryTone.Different && STYLES.different,
                        aspect.tone === VoiceHistoryTone.Changed && STYLES.changed,
                    ]}
                >
                    {aspect.status}
                </Text>
                {aspect.figureLabel === null ? null : <Text style={STYLES.figure}>{aspect.figureLabel}</Text>}
            </View>
            <VoiceHistorySparkline measure={aspect.shownMeasure} tone={aspect.tone} />
            <ChevronRight size={16} color={PaperInk.CHEVRON_SOFT} strokeWidth={2.4} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    changed: { color: PaperInk.OCHRE_INK },
    different: { color: PaperInk.TEXT },
    figure: { fontSize: 12, color: PaperInk.TEXT_MUTED, fontVariant: [Typeface.TABULAR_NUMS] },
    name: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        minHeight: 66,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 14,
    },
    status: { fontSize: 12, lineHeight: 16, color: PaperInk.TEXT_MUTED },
    texts: { flex: 1, gap: 2 },
});
