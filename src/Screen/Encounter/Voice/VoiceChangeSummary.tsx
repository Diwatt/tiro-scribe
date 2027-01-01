import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { VoiceChangeView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChangeView';
import { VoiceBeforeAfter } from './VoiceBeforeAfter';
import { VoiceGapScale } from './VoiceGapScale';

interface Props {
    change: VoiceChangeView;
    onPress?: () => void;
}

/** One change in words, with its small figure, its gap level and how long it lasts; opens the detail. */
export function VoiceChangeSummary({ change, onPress }: Props): React.JSX.Element {
    return (
        <Pressable
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
            onPress={onPress}
            accessibilityRole="button"
        >
            <View style={STYLES.body}>
                <View style={STYLES.line}>
                    <Text style={STYLES.title}>{change.heading.title}</Text>
                    <Text style={STYLES.since}>{change.heading.since}</Text>
                </View>
                <View style={STYLES.line}>
                    <VoiceBeforeAfter figure={change.figure} />
                    <VoiceGapScale gap={change.gap} />
                </View>
            </View>
            <ChevronRight size={18} color={PaperInk.OCHRE} strokeWidth={2.4} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    body: { flex: 1, gap: 6 },
    line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    pressed: { opacity: 0.7 },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.OCHRE_LINE,
        backgroundColor: PaperInk.OCHRE_WASH,
    },
    since: { fontSize: 12, color: PaperInk.OCHRE_INK },
    title: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
});
