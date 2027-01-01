import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Text } from '@/Components';
import { PaperInk } from '@/theme/PaperInk';
import { EvolutionEntryKind } from '@/ViewModel/PatientSearch/Value/EvolutionEntryKind';
import type { EvolutionEntryView } from '@/ViewModel/PatientSearch/Value/EvolutionEntryView';
import type { SearchResultView } from '@/ViewModel/PatientSearch/Value/SearchResultView';
import { SearchResultCard } from './SearchResultCard';

interface Props {
    entry: EvolutionEntryView;
    onOpenPassage?: (passage: SearchResultView) => void;
    onSeePassages?: (encounterId: string) => void;
}

/** One chronological row: a filled dot with its passages, or a hollow dot with
 * the dated absence or pending preparation. */
export function PatientEvolutionEntry({ entry, onOpenPassage, onSeePassages }: Props): React.JSX.Element {
    if (entry.kind !== EvolutionEntryKind.Present) {
        return (
            <View style={STYLES.row}>
                <View style={[STYLES.dot, STYLES.hollowDot]} />
                <Text style={STYLES.status}>{`${entry.dateLabel} · ${entry.statusLabel ?? ''}`}</Text>
            </View>
        );
    }
    const encounterId = entry.encounterId;
    const passageCountLabel = entry.passageCountLabel;

    return (
        <View style={STYLES.row}>
            <View style={[STYLES.dot, STYLES.filledDot]} />
            <View style={STYLES.present}>
                <Text style={STYLES.date}>{entry.dateLabel}</Text>
                {entry.passages.map((passage) => (
                    <SearchResultCard
                        key={passage.target.chunkId}
                        passage={passage}
                        isDateShown={false}
                        onOpen={onOpenPassage}
                    />
                ))}
                {passageCountLabel !== null && encounterId !== null && onSeePassages !== undefined ? (
                    <PillButton
                        label={passageCountLabel}
                        kind={ButtonKind.Outline}
                        isCompact
                        onPress={() => onSeePassages(encounterId)}
                    />
                ) : null}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    date: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: PaperInk.TEXT },
    dot: { width: 10, height: 10, marginTop: 5, borderRadius: 5 },
    filledDot: { backgroundColor: PaperInk.INK },
    hollowDot: { borderWidth: 1.5, borderColor: PaperInk.LINE_STRONG, backgroundColor: PaperInk.PAPER },
    present: { flex: 1, gap: 8 },
    row: { flexDirection: 'row', gap: 10 },
    status: { flex: 1, fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
});
