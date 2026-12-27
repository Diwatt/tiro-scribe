import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { PillButton, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { EncounterSummaryDisplay } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';

interface Props {
    summary: EncounterSummaryDisplay | null;
    onGenerate?: () => void;
}

/** Clinical summary tab: the free-text paragraphs of the summary, the map
 * progress while the merge has not landed, and the on-demand generation
 * when no summary was prepared. */
export function EncounterSummaryTab({ summary, onGenerate }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    if (summary === null) {
        return (
            <View style={STYLES.tab}>
                <Text style={STYLES.empty}>{LL.encounterScreen.summaryEmpty()}</Text>
                {onGenerate === undefined ? null : (
                    <PillButton label={LL.encounterScreen.summaryGenerate()} onPress={onGenerate} />
                )}
            </View>
        );
    }

    return (
        <View style={STYLES.tab}>
            {summary.shouldShowProgress() ? (
                <View style={STYLES.progress}>
                    <Text style={STYLES.progressText}>
                        {LL.encounterScreen.summaryInProgress({ count: summary.nbBlocks })}
                    </Text>
                </View>
            ) : null}
            {summary.shouldShowEmpty() ? (
                <Text style={STYLES.empty}>{LL.encounterScreen.summaryEmpty()}</Text>
            ) : (
                summary.paragraphs.map((paragraph, index) => (
                    <Text key={`paragraph-${index}`} style={STYLES.paragraph}>
                        {paragraph}
                    </Text>
                ))
            )}
        </View>
    );
}

const STYLES = StyleSheet.create({
    empty: {
        color: PaperInk.TEXT_MUTED,
        fontSize: 13,
        lineHeight: 18,
        paddingHorizontal: 6,
        paddingVertical: 28,
        textAlign: 'center',
    },
    paragraph: {
        color: PaperInk.TEXT,
        fontSize: 16,
        lineHeight: 24,
        marginBottom: 12,
        paddingHorizontal: 4,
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
});
