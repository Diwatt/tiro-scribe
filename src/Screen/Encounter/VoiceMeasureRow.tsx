import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { LevelDots, MeasureBar, RecentMark, RecentStrip, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { DecimalLabel, HabitStatus, MeasureTrendKind, type VoiceMeasure } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceMeasureWording } from './VoiceMeasureWording';

interface Props {
    measure: VoiceMeasure;
}

/** One measure against the patient's habit: value, recent encounters, usual band and, when out of it, size and persistence. */
export function VoiceMeasureRow({ measure }: Props): React.JSX.Element {
    const { LL, locale } = useLocalization();
    const digits = measure.getFractionDigits();
    const format = (value: number): string => DecimalLabel.format(value, locale, digits);
    const unit = VoiceMeasureWording.unit(LL, measure.kind);
    const isOut = measure.isOutOfHabit();
    const excess = measure.getExcess();
    const habit = measure.habit;
    const nbOut = measure.recent.filter((mark) => mark === RecentMark.OutOfRange).length;
    const trend = measure.trend;
    const trendLabel = (): string => {
        if (!trend) {
            return '';
        }
        switch (trend.kind) {
            case MeasureTrendKind.Above:
                return LL.encounterScreen.trendAbove({ count: trend.nbEncounters });
            case MeasureTrendKind.Below:
                return LL.encounterScreen.trendBelow({ count: trend.nbEncounters });
            case MeasureTrendKind.Rising:
                return LL.encounterScreen.trendRising({ count: trend.nbEncounters });
            case MeasureTrendKind.Falling:
                return LL.encounterScreen.trendFalling({ count: trend.nbEncounters });
        }
    };

    return (
        <View style={[STYLES.row, isOut && STYLES.rowOut]}>
            <View style={STYLES.left}>
                <Text style={STYLES.name}>{VoiceMeasureWording.measureName(LL, measure.kind)}</Text>
                <Text style={[STYLES.value, isOut && STYLES.valueOut]}>
                    {format(measure.value)} <Text style={STYLES.unit}>{unit}</Text>
                </Text>
                <RecentStrip
                    marks={measure.recent}
                    label={LL.encounterScreen.recentLabel({ count: nbOut, total: measure.recent.length })}
                />
            </View>
            <View style={STYLES.right}>
                <MeasureBar
                    value={measure.getPosition(measure.value)}
                    bandStart={habit ? measure.getPosition(habit.low) : undefined}
                    bandEnd={habit ? measure.getPosition(habit.high) : undefined}
                    median={habit ? measure.getPosition(habit.median) : undefined}
                    isOut={isOut}
                />
                <Text style={STYLES.caption}>
                    {habit
                        ? LL.encounterScreen.usual({ low: format(habit.low), high: format(habit.high) })
                        : LL.encounterScreen.habitFrom({ required: HabitStatus.REQUIRED_ENCOUNTERS })}
                </Text>
                {isOut ? (
                    <>
                        <View style={STYLES.excess}>
                            <LevelDots level={measure.getDeviationLevel()} />
                            <Text style={STYLES.excessText}>
                                {excess > 0
                                    ? LL.encounterScreen.excessAbove({ amount: format(excess), unit })
                                    : LL.encounterScreen.excessBelow({ amount: format(-excess), unit })}
                            </Text>
                        </View>
                        {trend ? <Text style={STYLES.trend}>{trendLabel()}</Text> : null}
                    </>
                ) : null}
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    caption: { fontSize: 11, lineHeight: 14, color: PaperInk.TEXT_SOFT },
    excess: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    excessText: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: PaperInk.OCHRE_INK },
    left: { width: 116, gap: 2 },
    name: { fontSize: 12, lineHeight: 15, color: PaperInk.TEXT_MUTED },
    right: { flex: 1, gap: 4 },
    row: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 14,
        marginBottom: 6,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    rowOut: { borderColor: PaperInk.OCHRE_LINE, backgroundColor: PaperInk.OCHRE_WASH },
    trend: { fontSize: 11, lineHeight: 14, color: PaperInk.OCHRE_INK },
    unit: { fontSize: 11, fontWeight: '500', color: PaperInk.TEXT_MUTED },
    value: { fontSize: 17, fontWeight: '700', color: PaperInk.TEXT, fontVariant: ['tabular-nums'] },
    valueOut: { color: PaperInk.OCHRE_INK },
});
