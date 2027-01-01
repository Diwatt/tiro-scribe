import { ChevronLeft } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Panel, RecentStrip, RecentStripMark, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { RecentMark } from '@/Pipeline';
import { VoiceHistoryChart } from '@/Screen/Voice/VoiceHistoryChart';
import { PaperInk } from '@/theme/PaperInk';
import type { VoiceChangeView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceChangeView';
import type { MeasureView } from '@/ViewModel/Voice/History/Value/MeasureView';
import { VoiceBeforeAfter } from './VoiceBeforeAfter';
import { VoiceGapScale } from './VoiceGapScale';
import { VoiceHistoryLink } from './VoiceHistoryLink';
import { VoiceMomentPanel } from './VoiceMomentPanel';
import { VoiceTechnicalTable } from './VoiceTechnicalTable';

interface Props {
    change: VoiceChangeView;
    historyMeasure?: MeasureView | null;
    onOpenHistory?: () => void;
    onOpenTranscript?: (startMs: number) => void;
    onBack?: () => void;
}

/** One change opened: its figure and gap, a plain sentence, its last encounters, what is counted, then the folded technical figures. */
export function VoiceChangeExplanation({
    change,
    historyMeasure,
    onOpenHistory,
    onOpenTranscript,
    onBack,
}: Props): React.JSX.Element {
    const hasHistory = historyMeasure != null && historyMeasure.getPlottedPoints().length > 0;
    const { LL } = useLocalization();
    const marks = change.recent.marks.map((mark) => {
        if (mark === RecentMark.OutOfRange) {
            return RecentStripMark.OutOfRange;
        }

        return mark === RecentMark.Missing ? RecentStripMark.Missing : RecentStripMark.InRange;
    });

    return (
        <View style={STYLES.detail}>
            <Pressable style={STYLES.back} onPress={onBack} accessibilityRole="button">
                <ChevronLeft size={22} color={PaperInk.INK} strokeWidth={2.4} />
                <Text style={STYLES.backLabel}>{LL.voiceTab.detailBack()}</Text>
            </Pressable>
            <View style={STYLES.heading}>
                <Text style={STYLES.title} accessibilityRole="header">
                    {change.heading.title}
                </Text>
                <View style={STYLES.figureLine}>
                    <VoiceBeforeAfter figure={change.figure} isLarge />
                    <VoiceGapScale gap={change.gap} isLarge />
                </View>
                <Text style={STYLES.sentence}>{change.explanation.todaySentence}</Text>
            </View>
            {hasHistory && historyMeasure != null ? (
                <Panel>
                    <Text style={STYLES.cardTitle}>{LL.voiceTab.recentTitle()}</Text>
                    <VoiceHistoryChart
                        measure={historyMeasure}
                        label={LL.voiceHistory.chartLabel({ name: historyMeasure.name })}
                        height={120}
                    />
                    {historyMeasure.habit.rangeLabel !== null ? (
                        <Text style={STYLES.body}>{historyMeasure.habit.rangeLabel}</Text>
                    ) : null}
                    <Text style={STYLES.body}>{change.recent.since}</Text>
                </Panel>
            ) : change.recent.marks.length > 0 ? (
                <Panel>
                    <Text style={STYLES.cardTitle}>{LL.voiceTab.recentTitle()}</Text>
                    <RecentStrip marks={marks} label={change.recent.label} />
                    <Text style={STYLES.body}>{change.recent.since}</Text>
                </Panel>
            ) : null}
            {change.explanation.moments === null ? null : (
                <VoiceMomentPanel moments={change.explanation.moments} onOpenTranscript={onOpenTranscript} />
            )}
            <View style={STYLES.definition}>
                <Text style={STYLES.definitionTitle}>{LL.voiceTab.definitionTitle()}</Text>
                <Text style={STYLES.body}>{change.explanation.definition}</Text>
            </View>
            <VoiceTechnicalTable rows={change.explanation.technicalRows} />
            <VoiceHistoryLink onPress={onOpenHistory} />
            <Text style={STYLES.footnote}>{LL.voiceTab.disclaimer()}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    backLabel: { fontSize: 17, color: PaperInk.INK },
    body: { fontSize: 13, lineHeight: 19, color: PaperInk.INK_PRESSED },
    cardTitle: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    definition: {
        gap: 4,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 20,
        backgroundColor: PaperInk.CHIP,
    },
    definitionTitle: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT },
    detail: { gap: 12 },
    figureLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 4 },
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_SOFT, paddingHorizontal: 6 },
    heading: { gap: 6, paddingHorizontal: 4 },

    sentence: { fontSize: 15, lineHeight: 22, color: PaperInk.INK_PRESSED },
    title: { fontSize: 26, fontWeight: '700', color: PaperInk.TEXT },
});
