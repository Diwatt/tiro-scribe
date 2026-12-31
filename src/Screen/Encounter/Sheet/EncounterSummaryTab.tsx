import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { ButtonKind, PillButton, Text } from '@/Components';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { EncounterSummaryKind, type SummaryContentView } from '@/ViewModel/Encounter/Sheet/Value/SummaryContentView';

interface Props {
    summary: SummaryContentView;
    onGenerate?: () => void;
}

/** Clinical summary tab: the complete summary with its origin, or the one card
 * that says why there is no summary yet and what the therapist can do. */
export function EncounterSummaryTab({ summary, onGenerate }: Props): React.JSX.Element {
    if (summary.kind === EncounterSummaryKind.Ready) {
        return (
            <View style={STYLES.tab}>
                {summary.paragraphs.map((paragraph) => (
                    <Text key={paragraph} style={STYLES.paragraph}>
                        {paragraph}
                    </Text>
                ))}
                {summary.body === null ? null : <Text style={STYLES.origin}>{summary.body}</Text>}
            </View>
        );
    }

    return (
        <View style={STYLES.tab}>
            <View style={STYLES.card}>
                {summary.title === null ? null : <Text style={STYLES.cardTitle}>{summary.title}</Text>}
                {summary.body === null ? null : <Text style={STYLES.cardBody}>{summary.body}</Text>}
                {summary.hasAction() && onGenerate !== undefined ? (
                    <PillButton
                        label={summary.actionLabel ?? ''}
                        kind={summary.isActionPrimary() ? ButtonKind.Primary : ButtonKind.Outline}
                        height={Metric.PILL_IN_CARD_HEIGHT}
                        onPress={onGenerate}
                    />
                ) : null}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: {
        gap: 10,
        padding: 16,
        borderRadius: Metric.RADIUS_CARD,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    cardBody: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    cardTitle: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: PaperInk.TEXT },
    origin: {
        fontSize: 13,
        lineHeight: 18,
        color: PaperInk.TEXT_MUTED,
        paddingHorizontal: 4,
        marginTop: 6,
    },
    paragraph: {
        color: PaperInk.TEXT,
        fontSize: 16,
        lineHeight: 24,
        marginBottom: 14,
        paddingHorizontal: 4,
    },
    tab: { paddingTop: 2 },
});
