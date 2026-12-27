import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationBar, Panel, ScreenFrame, SectionLabel, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceHistoryView } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { VoiceHistoryMeasureCard } from './VoiceHistoryMeasureCard';
import { VoiceHistoryMeasureSelector } from './VoiceHistoryMeasureSelector';

interface Props {
    view: VoiceHistoryView;
    selectedKind: ProsodyMeasureKind;
    onSelectKind?: (kind: ProsodyMeasureKind) => void;
    onOpenEncounter?: (encounterId: string) => void;
    onBack?: () => void;
}

/** "Their voice over time": the patient's history per measure, the habit band
 * and the encounters set aside with their plain reason. */
export function VoiceHistoryScreen({ view, selectedKind, onSelectKind, onOpenEncounter, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const activeMeasure = view.getMeasureOf(selectedKind) ?? view.measures[0] ?? null;
    const hasSessions = view.measures.some((measure) => measure.points.length > 0);

    return (
        <ScreenFrame>
            <NavigationBar backLabel={view.title} onBack={onBack} />
            <View style={STYLES.heading}>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {LL.voiceHistory.open()}
                </Text>
                <Text style={TypeScale.CAPTION}>{view.subtitle}</Text>
            </View>
            <Panel style={STYLES.hero}>
                <Text style={STYLES.context}>{view.headlineContext}</Text>
                <Text style={STYLES.headline}>{view.headline}</Text>
                <Text style={STYLES.detail}>{view.headlineDetail}</Text>
            </Panel>
            {view.missingHabitLabel !== null ? (
                <Text style={STYLES.missing}>{view.missingHabitLabel}</Text>
            ) : null}
            {hasSessions ? (
                <>
                    <SectionLabel label={LL.voiceHistory.sessionsSection()} />
                    <VoiceHistoryMeasureSelector
                        measures={view.measures}
                        selectedKind={activeMeasure?.kind ?? null}
                        onSelectKind={onSelectKind}
                    />
                    {activeMeasure === null ? (
                        <Text style={STYLES.empty}>{LL.voiceHistory.noSessions()}</Text>
                    ) : (
                        <VoiceHistoryMeasureCard measure={activeMeasure} onOpenEncounter={onOpenEncounter} />
                    )}
                </>
            ) : (
                <Text style={STYLES.empty}>{LL.voiceHistory.noSessions()}</Text>
            )}
            <Text style={STYLES.bandNote}>{view.bandNote}</Text>
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    bandNote: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT, paddingHorizontal: 4 },
    context: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    detail: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED },
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    heading: { gap: 4, paddingHorizontal: 4 },
    hero: { borderRadius: 22, gap: 6 },
    headline: { fontSize: 19, lineHeight: 26, fontWeight: '600', color: PaperInk.TEXT },
    missing: { fontSize: 13, lineHeight: 19, color: PaperInk.TEXT_SOFT, paddingHorizontal: 4 },
    title: { fontWeight: '800' },
});
