import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    leading: ReactNode;
    label: string;
    detail?: string | null;
    onPress?: () => void;
}

/** One answer to « whose voice is this »: same visual weight as its neighbours, no primary button. */
export function PatientChoice({ leading, label, detail = null, onPress }: Props): React.JSX.Element {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            {leading}
            <View style={STYLES.texts}>
                <Text style={STYLES.label}>{label}</Text>
                {detail === null ? null : <Text style={STYLES.detail}>{detail}</Text>}
            </View>
            <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.2} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    detail: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    label: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    texts: { flex: 1, gap: 2 },
});
