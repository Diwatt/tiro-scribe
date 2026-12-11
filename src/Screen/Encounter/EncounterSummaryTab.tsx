import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { EncounterSummaryDisplay } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { SummaryFactRow } from './SummaryFactRow';

interface Props {
    summary: EncounterSummaryDisplay | null;
    onOpenTurn?: (turnId: string) => void;
}

/** Clinical summary tab: the themes, the cited facts, and the map progress. */
export function EncounterSummaryTab({ summary, onOpenTurn }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    if (summary === null) {
        return (
            <View style={STYLES.tab}>
                <Text style={STYLES.empty}>{LL.encounterScreen.summaryEmpty()}</Text>
            </View>
        );
    }

    const isEmpty = summary.themes.length === 0 && summary.facts.length === 0;

    return (
        <View style={STYLES.tab}>
            {summary.isComplete ? null : (
                <View style={STYLES.progress}>
                    <Text style={STYLES.progressText}>
                        {LL.encounterScreen.summaryInProgress({ count: summary.nbBlocks })}
                    </Text>
                </View>
            )}
            {isEmpty ? (
                <Text style={STYLES.empty}>{LL.encounterScreen.summaryEmpty()}</Text>
            ) : (
                <>
                    <SectionLabel label={LL.encounterScreen.summaryThemes()} />
                    <View style={STYLES.themes}>
                        {summary.themes.map((theme) => (
                            <View key={theme} style={STYLES.themeRow}>
                                <View style={STYLES.bullet} />
                                <Text style={STYLES.theme}>{theme}</Text>
                            </View>
                        ))}
                    </View>
                    <SectionLabel label={LL.encounterScreen.summaryFacts()} />
                    {summary.facts.map((fact) => (
                        <SummaryFactRow key={`${fact.turnId}-${fact.text}`} fact={fact} onOpenTurn={onOpenTurn} />
                    ))}
                </>
            )}
        </View>
    );
}

const STYLES = StyleSheet.create({
    bullet: { backgroundColor: PaperInk.OCHRE, borderRadius: 3, height: 6, marginTop: 7, width: 6 },
    empty: {
        color: PaperInk.TEXT_MUTED,
        fontSize: 13,
        lineHeight: 18,
        paddingHorizontal: 6,
        paddingVertical: 28,
        textAlign: 'center',
    },
    progress: {
        backgroundColor: PaperInk.OCHRE_SOFT,
        borderRadius: 14,
        marginBottom: 14,
        marginHorizontal: 4,
        paddingHorizontal: 12,
        paddingVertical: 9,
    },
    progressText: { color: PaperInk.OCHRE_INK, fontSize: 12, lineHeight: 17 },
    tab: { paddingTop: 2 },
    theme: { color: PaperInk.INK, flex: 1, fontSize: 14, lineHeight: 20 },
    themeRow: { alignItems: 'flex-start', flexDirection: 'row', gap: 9, paddingHorizontal: 4, paddingVertical: 4 },
    themes: { marginBottom: 10 },
});
