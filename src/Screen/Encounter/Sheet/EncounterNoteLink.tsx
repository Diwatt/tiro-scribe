import { ChevronRight, PenLine } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    onPress?: () => void;
}

/** The way from the summary to the therapist's own notes. */
export function EncounterNoteLink({ onPress }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="button"
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            <PenLine size={19} color={PaperInk.INK} strokeWidth={2.2} />
            <View style={STYLES.texts}>
                <Text style={STYLES.title}>{LL.encounterNote.title()}</Text>
                <Text style={STYLES.hint}>{LL.encounterNote.hint()}</Text>
            </View>
            <ChevronRight size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    hint: { fontSize: 13, lineHeight: 18, color: PaperInk.TEXT_MUTED },
    pressed: { backgroundColor: PaperInk.PAPER },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 54,
        marginTop: 20,
        paddingVertical: 8,
        paddingLeft: 16,
        paddingRight: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
    },
    texts: { flex: 1, gap: 1 },
    title: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
});
