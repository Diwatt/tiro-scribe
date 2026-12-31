import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    onPress?: () => void;
}

/** Link to the patient's voice history; hidden without a target. */
export function VoiceHistoryLink({ onPress }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    if (onPress === undefined) {
        return null;
    }

    return (
        <Pressable style={STYLES.link} onPress={onPress} accessibilityRole="button">
            <Text style={STYLES.label}>{LL.voiceHistory.open()}</Text>
            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    label: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    link: {
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        paddingHorizontal: 16,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE_BUTTON,
        backgroundColor: PaperInk.CARD,
    },
});
