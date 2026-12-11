import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { SummaryFactLine } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    fact: SummaryFactLine;
    onOpenTurn?: (turnId: string) => void;
}

/** One cited fact: its turn cue and speaker, opening the transcript on tap. */
export function SummaryFactRow({ fact, onOpenTurn }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={LL.encounterScreen.summaryOpenTurn({ time: fact.time })}
            onPress={() => onOpenTurn?.(fact.turnId)}
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            <View style={STYLES.head}>
                <Text style={STYLES.time}>{fact.time}</Text>
                <Text style={STYLES.speaker}>{fact.speakerLabel}</Text>
            </View>
            <Text style={STYLES.text}>{fact.text}</Text>
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    head: { alignItems: 'center', flexDirection: 'row', gap: 8 },
    pressed: { opacity: 0.6 },
    row: {
        borderBottomColor: PaperInk.LINE,
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: 3,
        paddingHorizontal: 4,
        paddingVertical: 10,
    },
    speaker: { color: PaperInk.TEXT_MUTED, fontSize: 12, fontWeight: '700' },
    text: { color: PaperInk.INK, fontSize: 14, lineHeight: 20 },
    time: { color: PaperInk.TEXT_MUTED, fontSize: 12, fontVariant: ['tabular-nums'] },
});
