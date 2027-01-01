import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, Panel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { MeasureView } from '@/ViewModel/Voice/History/Value/MeasureView';
import { VoiceHistoryChart } from './VoiceHistoryChart';
import { VoiceHistoryLegend } from './VoiceHistoryLegend';
import { VoiceHistoryEncounter } from './VoiceHistoryEncounter';

interface Props {
    measure: MeasureView;
    onOpenEncounter?: (encounterId: string) => void;
}

/** One measure opened: what it counts, its chart, then its value encounter by encounter, latest first. */
export function VoiceHistoryMeasureCard({ measure, onOpenEncounter }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.card}>
            <Panel>
                <View style={STYLES.head}>
                    <Text style={STYLES.name}>{measure.name}</Text>
                    <Text style={STYLES.definition}>{measure.definition}</Text>
                    {measure.habit.rangeLabel === null ? null : (
                        <Text style={STYLES.meta}>{measure.habit.rangeLabel}</Text>
                    )}
                </View>
                {measure.getPlottedPoints().length === 0 ? (
                    <Text style={STYLES.meta}>{LL.voiceHistory.statusNotMeasured()}</Text>
                ) : (
                    <>
                        <VoiceHistoryChart
                            measure={measure}
                            label={LL.voiceHistory.chartLabel({ name: measure.name })}
                            height={120}
                        />
                        <View style={STYLES.dates}>
                            <Text style={TypeScale.FOOTNOTE}>{measure.firstDateLabel}</Text>
                            <Text style={TypeScale.FOOTNOTE}>{measure.lastDateLabel}</Text>
                        </View>
                        <VoiceHistoryLegend
                            usualLabel={measure.habit.usualLabel}
                            tones={measure.points.map((point) => point.tone)}
                            hasCurrentEncounter={measure.points.some((point) => point.isCurrentEncounter)}
                        />
                    </>
                )}
            </Panel>
            {measure.points.length === 0 ? null : (
                <GroupedList>
                    {[...measure.points].reverse().map((point) => (
                        <VoiceHistoryEncounter key={point.encounterId} point={point} onPress={onOpenEncounter} />
                    ))}
                </GroupedList>
            )}
        </View>
    );
}

const STYLES = StyleSheet.create({
    card: { gap: 12 },
    dates: { flexDirection: 'row', justifyContent: 'space-between' },
    definition: { fontSize: 14, lineHeight: 20, color: PaperInk.INK_PRESSED },
    head: { gap: 4 },
    meta: { fontSize: 13, color: PaperInk.TEXT_MUTED },
    name: { fontSize: 16, fontWeight: '600', color: PaperInk.TEXT },
});
