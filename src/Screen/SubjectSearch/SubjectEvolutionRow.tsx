import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectEvolutionEntryKind } from '@/ViewModel/SubjectSearch/Value/SubjectEvolutionEntryKind';
import type { SubjectEvolutionEntryView } from '@/ViewModel/SubjectSearch/Value/SubjectEvolutionEntryView';
import type { SubjectPassageView } from '@/ViewModel/SubjectSearch/Value/SubjectPassageView';
import { SubjectPassageCard } from './SubjectPassageCard';

interface Props {
    entry: SubjectEvolutionEntryView;
    onOpenPassage?: (passage: SubjectPassageView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** One chronological evolution row: a filled dot with the closest passage when
 * the theme is present, a hollow dot with its dated absence otherwise. */
export function SubjectEvolutionRow({ entry, onOpenPassage, onSeePassages }: Props): React.JSX.Element {
    if (entry.kind !== SubjectEvolutionEntryKind.Present) {
        return (
            <View style={STYLES.absentRow}>
                <View style={STYLES.hollowDot} />
                <Text style={STYLES.absentText}>{`${entry.dateLabel} · ${entry.absentLabel ?? ''}`}</Text>
            </View>
        );
    }
    const encounterId = entry.encounterId;
    const passageCountLabel = entry.passageCountLabel;

    return (
        <View style={STYLES.presentRow}>
            <View style={STYLES.presentHead}>
                <View style={STYLES.filledDot} />
                <Text style={STYLES.date}>{entry.dateLabel}</Text>
            </View>
            {entry.passage === null ? null : (
                <SubjectPassageCard passage={entry.passage} isDateShown={false} onOpen={onOpenPassage} />
            )}
            {passageCountLabel !== null && encounterId !== null && onSeePassages !== undefined ? (
                <PillButton
                    label={passageCountLabel}
                    kind={ButtonKind.Outline}
                    isCompact
                    onPress={() => onSeePassages(encounterId)}
                />
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    absentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 2 },
    absentText: { flex: 1, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    date: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    filledDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PaperInk.INK },
    hollowDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
        borderWidth: 1.5,
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.PAPER,
    },
    presentHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    presentRow: { gap: 8, paddingVertical: 4 },
});
