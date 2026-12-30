import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    label: string | null;
    isVisible: boolean;
    onPress?: () => void;
}

/** The voice-changes banner of the transcript tab: nothing while every measure
 * is ready or the tab is elsewhere. */
export function EncounterVoiceChangesBanner({ label, isVisible, onPress }: Props): React.JSX.Element | null {
    if (!isVisible || label === null) {
        return null;
    }

    return (
        <Pressable
            style={({ pressed }) => [STYLES.banner, pressed && STYLES.pressed]}
            onPress={onPress}
            accessibilityRole="button"
        >
            <View style={STYLES.dot} />
            <Text style={[STYLES.text, STYLES.strong]}>{label}</Text>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: PaperInk.OCHRE_SOFT,
    },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PaperInk.OCHRE },
    pressed: { opacity: 0.7 },
    strong: { fontWeight: '700' },
    text: { flex: 1, fontSize: 13, lineHeight: 18, color: PaperInk.OCHRE_INK },
});
