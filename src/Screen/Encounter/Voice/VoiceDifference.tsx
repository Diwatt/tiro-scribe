import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { EarlierDifferenceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/EarlierDifferenceView';
import { VoiceBeforeAfter } from './VoiceBeforeAfter';

interface Props {
    difference: EarlierDifferenceView;
    onPress?: () => void;
}

/** One difference with the earlier encounters, in neutral grey: always marked as to confirm. */
export function VoiceDifference({ difference, onPress }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
            onPress={onPress}
            accessibilityRole="button"
        >
            <View style={STYLES.body}>
                <Text style={STYLES.title}>{difference.title}</Text>
                <View style={STYLES.line}>
                    <VoiceBeforeAfter figure={difference.figure} isToConfirm />
                    <Text style={STYLES.toConfirm}>{LL.voiceTab.toConfirm()}</Text>
                </View>
            </View>
            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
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
        borderColor: PaperInk.TRACK,
        backgroundColor: PaperInk.CHIP,
    },
    title: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    toConfirm: { fontSize: 12, color: PaperInk.TEXT_MUTED },
});
