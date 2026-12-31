import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, Panel, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { MeasureView } from '@/ViewModel/Voice/History/Value/MeasureView';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import { VoiceHistoryChart } from './VoiceHistoryChart';
import { VoiceHistoryExcludedRow } from './VoiceHistoryExcludedRow';
import { VoiceHistoryLegend } from './VoiceHistoryLegend';

interface Props {
    measure: MeasureView;
    onOpenEncounter?: (encounterId: string) => void;
}

/** The selected measure: chart, dates and legend, then its set-aside encounters. */
export function VoiceHistoryMeasureCard({ measure, onOpenEncounter }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const excluded = measure.getExcludedPoints();
    const plottedCount = measure.getPlottedPoints().length;

    return (
        <View style={STYLES.card}>
            <Panel>
                <View style={STYLES.head}>
                    <Text style={STYLES.name}>{measure.name}</Text>
                    {measure.habitRangeLabel !== null ? (
                        <Text style={STYLES.meta}>{measure.habitRangeLabel}</Text>
                    ) : null}
                </View>
                {plottedCount > 0 ? (
                    <>
                        <VoiceHistoryChart
                            measure={measure}
                            label={LL.voiceHistory.chartLabel({ name: measure.name })}
                        />
                        <View style={STYLES.dates}>
                            <Text style={TypeScale.FOOTNOTE}>{measure.firstDateLabel}</Text>
                            <Text style={TypeScale.FOOTNOTE}>{measure.lastDateLabel}</Text>
                        </View>
                        <VoiceHistoryLegend hasCurrentEncounter={measure.points.some((point) => point.isCurrentEncounter)} />
                    </>
                ) : (
                    <Text style={STYLES.empty}>{LL.voiceHistory.noSessions()}</Text>
                )}
            </Panel>
            {excluded.length > 0 ? (
                <>
                    <SectionLabel label={LL.voiceHistory.excludedSection()} detail={String(excluded.length)} />
                    <GroupedList>
                        {excluded.map((point) => (
                            <VoiceHistoryExcludedRow
                                key={point.encounterId}
                                point={point}
                                onPress={onOpenEncounter}
                            />
                        ))}
                    </GroupedList>
                </>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 12 },
    dates: { flexDirection: 'row', justifyContent: 'space-between' },
    empty: { fontSize: 14, lineHeight: 20, color: PaperInk.TEXT_MUTED, paddingHorizontal: 4 },
    head: { gap: 2 },
    meta: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    name: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
});
