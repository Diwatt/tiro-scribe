import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { Typeface } from '@/theme/Typeface';
import { PointTone } from '@/ViewModel/Voice/History/Value/PointTone';
import type { PointView } from '@/ViewModel/Voice/History/Value/PointView';

interface Props {
    point: PointView;
    onPress?: (encounterId: string) => void;
}

/** One encounter's date and value, or the plain reason why it does not count. */
export function VoiceHistoryPointRow({ point, onPress }: Props): React.JSX.Element {
    const isPressable = onPress !== undefined;
    const isExcluded = point.tone === PointTone.Excluded;

    return (
        <Pressable
            onPress={() => onPress?.(point.encounterId)}
            disabled={!isPressable}
            accessibilityRole={isPressable ? 'button' : undefined}
            style={({ pressed }) => [STYLES.row, pressed && STYLES.pressed]}
        >
            <View style={STYLES.texts}>
                <Text style={STYLES.date}>{point.dateLabel}</Text>
                {point.exclusionReasonLabel === null ? null : (
                    <Text style={STYLES.reason}>{point.exclusionReasonLabel}</Text>
                )}
            </View>
            {isExcluded ? null : <Text style={STYLES.value}>{point.valueLabel}</Text>}
            {isPressable ? <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} /> : null}
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    date: { fontSize: 15, color: PaperInk.TEXT },
    pressed: { backgroundColor: PaperInk.PAPER },
    reason: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    row: {
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: Metric.GUTTER,
        paddingVertical: 8,
    },
    texts: { flex: 1, minWidth: 0, gap: 2 },
    value: { fontSize: 14, color: PaperInk.TEXT, fontVariant: [Typeface.TABULAR_NUMS] },
});
