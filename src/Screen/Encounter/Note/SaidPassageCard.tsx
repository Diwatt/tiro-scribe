import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { SaidPassageView } from '@/ViewModel/Encounter/Note/Value/SaidPassageView';

interface Props {
    passage: SaidPassageView;
    onOpen?: (startMs: number) => void;
    onAdd?: (startMs: number) => void;
}

/** One passage said in the encounter and absent from the notes: open it, or add its words. */
export function SaidPassageCard({ passage, onOpen, onAdd }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <Panel style={STYLES.card}>
            <View style={STYLES.row}>
                <Text style={STYLES.topic}>{passage.topic}</Text>
                <Text style={STYLES.time}>{passage.timecode}</Text>
            </View>
            <Text style={STYLES.quote}>{passage.quote}</Text>
            <View style={STYLES.row}>
                <Pressable onPress={() => onOpen?.(passage.startMs)} accessibilityRole="button" style={STYLES.action}>
                    <Text style={STYLES.actionLabel}>{LL.noteComparison.open()}</Text>
                </Pressable>
                <Pressable
                    onPress={() => onAdd?.(passage.startMs)}
                    disabled={passage.isAdded}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: passage.isAdded }}
                    style={STYLES.action}
                >
                    <Text style={[STYLES.actionLabel, passage.isAdded && STYLES.added]}>
                        {passage.isAdded ? LL.noteComparison.added() : LL.noteComparison.add()}
                    </Text>
                </Pressable>
            </View>
        </Panel>
    );
}

const STYLES = StyleSheet.create({
    action: { minHeight: 44, justifyContent: 'center' },
    actionLabel: { fontSize: 14, fontWeight: '600', color: PaperInk.INK },
    added: { color: PaperInk.TEXT_MUTED },
    card: { gap: 8, paddingTop: 14, paddingBottom: 4 },
    quote: { fontSize: 15, lineHeight: 22, color: PaperInk.TEXT_READING },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
    time: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    topic: { flexShrink: 1, fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
});
