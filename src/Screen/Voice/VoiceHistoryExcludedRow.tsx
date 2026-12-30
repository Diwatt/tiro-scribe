import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import type { VoiceHistoryPointView } from '@/ViewModel/Voice/History/Value/VoiceHistoryPointView';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    point: VoiceHistoryPointView;
    onPress?: (encounterId: string) => void;
}

/** One set-aside encounter with its date and plain exclusion reason. */
export function VoiceHistoryExcludedRow({ point, onPress }: Props): React.JSX.Element {
    const isPressable = onPress !== undefined;

    return (
        <Pressable
            onPress={() => onPress?.(point.encounterId)}
            disabled={!isPressable}
            accessibilityRole={isPressable ? 'button' : undefined}
            style={({ pressed }) => [STYLES.row, pressed && isPressable && STYLES.pressed]}
        >
            <View style={STYLES.texts}>
                <Text style={STYLES.date}>{point.dateLabel}</Text>
                <Text style={STYLES.reason}>{point.exclusionReasonLabel ?? ''}</Text>
            </View>
            {isPressable ? <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} /> : null}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    date: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    reason: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    row: {
        minHeight: Metric.ROW_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 8,
    },
    texts: { flex: 1, minWidth: 0, gap: 2 },
});
