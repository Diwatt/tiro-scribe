import { ChevronRight } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { SourceView } from '@/ViewModel/PatientSearch/Synthesis/Value/SourceView';
import { SourceBadge } from './SourceBadge';

interface Props {
    source: SourceView;
    onOpen?: (source: SourceView) => void;
}

/** One source of the answer: the encounter's date and where to read it. */
export function SourceLink({ source, onOpen }: Props): React.JSX.Element {
    return (
        <Pressable onPress={() => onOpen?.(source)} accessibilityRole="button" style={STYLES.row}>
            <SourceBadge number={source.number} />
            <Text style={STYLES.label}>
                {source.dateLabel} · <Text style={source.startMs === null ? null : STYLES.time}>{source.placeLabel}</Text>
            </Text>
            <ChevronRight size={16} color={PaperInk.CHEVRON} strokeWidth={2.4} />
        </Pressable>
    );
}

const STYLES = StyleSheet.create({
    label: { flex: 1, fontSize: 14, color: PaperInk.TEXT },
    row: {
        minHeight: Metric.TOUCH,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE_STRONG,
    },
    time: { fontVariant: ['tabular-nums'] },
});
