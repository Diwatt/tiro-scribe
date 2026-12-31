import { ChevronRight, CircleDashed } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import type { SetAsideView } from '@/ViewModel/Encounter/Sheet/Voice/Value/SetAsideView';

interface Props {
    view: SetAsideView;
    onPress?: () => void;
}

/** The earlier encounters that do not count, leading to the voice history. */
export function VoiceSetAsideRow({ view, onPress }: Props): React.JSX.Element {
    return (
        <Pressable
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
            onPress={onPress}
            disabled={onPress === undefined}
            accessibilityRole={onPress === undefined ? undefined : 'button'}
        >
            <CircleDashed size={16} color={PaperInk.CHEVRON_SOFT} strokeWidth={2.4} />
            <View style={STYLES.texts}>
                <Text style={STYLES.title}>{view.title}</Text>
                <Text style={STYLES.detail}>{view.detail}</Text>
            </View>
            {onPress === undefined ? null : <ChevronRight size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 18,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    texts: { flex: 1, gap: 2 },
    title: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
});
