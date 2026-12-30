import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Tag, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { Tone } from '@/theme/Tone';
import type { SubjectPassageView } from '@/ViewModel/SubjectSearch/Value/SubjectPassageView';

interface Props {
    passage: SubjectPassageView;
    isDateShown?: boolean;
    onOpen?: (passage: SubjectPassageView) => void;
}

/** One dated passage: speaker, exact or near-meaning badge, relative time,
 * quote and the open-in-encounter action. */
export function SubjectPassageCard({ passage, isDateShown = true, onOpen }: Props): React.JSX.Element {
    return (
        <View style={STYLES.card}>
            <View style={STYLES.head}>
                {isDateShown ? <Text style={STYLES.date}>{passage.dateLabel}</Text> : null}
                <Text style={STYLES.speaker}>{passage.speakerLabel}</Text>
                <Tag label={passage.badgeLabel} tone={passage.isExactMatch ? Tone.Accent : Tone.Neutral} />
                <Text style={STYLES.time}>{passage.timestampLabel}</Text>
            </View>
            <Text style={STYLES.quote}>{passage.quote}</Text>
            {onOpen === undefined ? null : (
                <PillButton
                    label={passage.openLabel}
                    kind={ButtonKind.Outline}
                    isCompact
                    onPress={() => onOpen(passage)}
                />
            )}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        gap: 8,
        padding: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    date: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT },
    head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    quote: { fontSize: 15, lineHeight: 22, color: PaperInk.TEXT_READING },
    speaker: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    time: { fontSize: 12, color: PaperInk.TEXT_SOFT, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
});
