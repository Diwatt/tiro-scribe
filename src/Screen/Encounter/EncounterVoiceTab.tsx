import { ArrowDown, ArrowUp, ChevronRight, CircleSlash } from 'lucide-react-native';
import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BarChart, LineChart, Panel, SectionLabel } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import {
    DecimalLabel,
    EncounterVoice,
    HabitStatus,
    type RejectedMeasure,
    RejectedMeasureKind,
    ShiftDirection,
    VoiceMeasure,
} from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceMeasureRow } from './VoiceMeasureRow';
import { VoiceMeasureWording } from './VoiceMeasureWording';

interface Props {
    voice: EncounterVoice;
}

/** Voice tab: the encounter against the patient's habit first, then its curves. Before the habit exists, habit zones are greyed. */
export function EncounterVoiceTab({ voice }: Props): React.JSX.Element {
    const { LL, locale } = useLocalization();
    const { status, jointShift } = voice;
    const hasHabit = status.hasHabit();
    const rejectedLabel = (rejected: RejectedMeasure): string => {
        const seconds = DecimalLabel.formatSeconds(rejected.durationMs, locale);
        switch (rejected.kind) {
            case RejectedMeasureKind.Pitch:
                return LL.encounterScreen.rejectedPitch({ hertz: rejected.value, seconds });
            case RejectedMeasureKind.Pause:
                return LL.encounterScreen.rejectedPause({ seconds, time: rejected.time });
            case RejectedMeasureKind.Pace:
                return LL.encounterScreen.rejectedPace({ rate: rejected.value });
        }
    };
    const rejectedReason = (rejected: RejectedMeasure): string => {
        switch (rejected.kind) {
            case RejectedMeasureKind.Pitch:
                return LL.encounterScreen.rejectedPitchWhy();
            case RejectedMeasureKind.Pause:
                return LL.encounterScreen.rejectedPauseWhy();
            case RejectedMeasureKind.Pace:
                return LL.encounterScreen.rejectedPaceWhy();
        }
    };

    return (
        <View style={STYLES.tab}>
            <SectionLabel label={LL.encounterScreen.habitSection()} />
            <View style={STYLES.chips}>
                <Text style={[STYLES.chip, hasHabit && STYLES.chipGood]}>
                    {hasHabit
                        ? LL.encounterScreen.comparable()
                        : LL.encounterScreen.building({
                              current: status.nbComparableEncounters,
                              total: HabitStatus.REQUIRED_ENCOUNTERS,
                          })}
                </Text>
                <Text style={STYLES.chip}>{LL.encounterScreen.spoken({ minutes: status.spokenMinutes })}</Text>
                {status.isLowNoise ? <Text style={STYLES.chip}>{LL.encounterScreen.lowNoise()}</Text> : null}
                {hasHabit ? (
                    <Text style={STYLES.chip}>
                        {LL.encounterScreen.rangeOver({ count: status.nbComparableEncounters })}
                    </Text>
                ) : null}
            </View>

            {hasHabit ? (
                <Panel style={jointShift ? STYLES.jointPanel : undefined}>
                    <Text style={STYLES.cardTitle}>{LL.encounterScreen.jointTitle()}</Text>
                    <Text style={STYLES.body}>
                        {jointShift
                            ? LL.encounterScreen.jointSummary({
                                  count: jointShift.measures.length,
                                  encounters: jointShift.nbEncounters,
                              })
                            : LL.encounterScreen.jointNone()}
                    </Text>
                    {jointShift?.measures.map((shifted) => {
                        const isUp = shifted.direction === ShiftDirection.Up;
                        const Arrow = isUp ? ArrowUp : ArrowDown;

                        return (
                            <View key={shifted.kind} style={STYLES.shift}>
                                <Text style={STYLES.shiftName}>{VoiceMeasureWording.measureName(LL, shifted.kind)}</Text>
                                <View style={STYLES.shiftDirection}>
                                    <Text style={STYLES.shiftLabel}>
                                        {isUp ? LL.encounterScreen.rising() : LL.encounterScreen.falling()}
                                    </Text>
                                    <Arrow size={14} color={PaperInk.OCHRE_INK} strokeWidth={2.6} />
                                </View>
                            </View>
                        );
                    })}
                    <Text style={STYLES.footnote}>{LL.encounterScreen.jointFootnote()}</Text>
                </Panel>
            ) : (
                <View style={STYLES.ghost}>
                    <Text style={[STYLES.cardTitle, STYLES.ghostText]}>{LL.encounterScreen.jointTitle()}</Text>
                    <Text style={[STYLES.body, STYLES.ghostText]}>
                        {LL.encounterScreen.jointUnavailable({
                            required: HabitStatus.REQUIRED_ENCOUNTERS,
                            missing: status.getNbMissing(),
                        })}
                    </Text>
                    <View style={STYLES.ghostLine} />
                    <View style={STYLES.ghostLine} />
                    <View style={STYLES.ghostLine} />
                </View>
            )}

            {VoiceMeasure.GROUP_ORDER.map((group) => {
                const measures = voice.getMeasuresOf(group);
                if (measures.length === 0) {
                    return null;
                }

                return (
                    <View key={group} style={STYLES.group}>
                        <SectionLabel label={VoiceMeasureWording.groupName(LL, group)} />
                        {measures.map((measure) => (
                            <VoiceMeasureRow key={measure.kind} measure={measure} />
                        ))}
                    </View>
                );
            })}

            {voice.rejected.length > 0 ? (
                <Panel isPadded={false}>
                    <View style={STYLES.rejectedHead}>
                        <Text style={STYLES.cardTitle}>{LL.encounterScreen.rejectedTitle()}</Text>
                        <Text style={STYLES.footnote}>{LL.encounterScreen.rejectedBody()}</Text>
                    </View>
                    {voice.rejected.map((rejected) => (
                        <View key={`${rejected.kind}-${rejected.time}-${rejected.value}`} style={STYLES.rejected}>
                            <CircleSlash size={18} color={PaperInk.CHEVRON} strokeWidth={2.2} />
                            <View style={STYLES.rejectedText}>
                                <Text style={STYLES.rejectedWhat}>{rejectedLabel(rejected)}</Text>
                                <Text style={STYLES.footnote}>{rejectedReason(rejected)}</Text>
                            </View>
                        </View>
                    ))}
                </Panel>
            ) : null}

            <SectionLabel label={LL.encounterScreen.encounterSection()} />
            <Panel>
                <View style={STYLES.chartHead}>
                    <Text style={STYLES.cardTitle}>{LL.encounterScreen.pitchTitle()}</Text>
                    <Text style={STYLES.chartMeta}>
                        {LL.encounterScreen.pitchSummary({
                            median: DecimalLabel.format(voice.pitch.getMedian(), locale),
                        })}
                    </Text>
                </View>
                <LineChart
                    values={voice.pitch.values}
                    bandLows={voice.pitch.bandLows}
                    bandHighs={voice.pitch.bandHighs}
                    scaleMin={voice.pitch.scaleMin}
                    scaleMax={voice.pitch.scaleMax}
                    height={96}
                    label={LL.encounterScreen.pitchTitle()}
                />
                <View style={STYLES.axis}>
                    <Text style={STYLES.axisText}>{LL.encounterScreen.axisStart()}</Text>
                    <Text style={STYLES.axisText}>
                        {LL.encounterScreen.axisMinutes({ minutes: Math.round(voice.durationMinutes / 2) })}
                    </Text>
                    <Text style={STYLES.axisText}>
                        {LL.encounterScreen.axisMinutes({ minutes: voice.durationMinutes })}
                    </Text>
                </View>
            </Panel>
            <Panel>
                <View style={STYLES.chartHead}>
                    <Text style={STYLES.cardTitle}>{LL.encounterScreen.paceTitle()}</Text>
                    <Text style={STYLES.chartMeta}>{LL.encounterScreen.unitWordsPerMinute()}</Text>
                </View>
                <BarChart
                    values={voice.pace.values}
                    scaleMax={voice.pace.scaleMax}
                    height={56}
                    highlightBelow={EncounterVoice.SLOW_PACE_BELOW}
                    label={LL.encounterScreen.paceTitle()}
                />
                <Text style={STYLES.footnote}>
                    {LL.encounterScreen.paceFootnote({ threshold: EncounterVoice.SLOW_PACE_BELOW })}
                </Text>
            </Panel>
            <Panel>
                <View style={STYLES.chartHead}>
                    <Text style={STYLES.cardTitle}>{LL.encounterScreen.intensityTitle()}</Text>
                    <Text style={STYLES.chartMeta}>{LL.encounterScreen.intensityUnit()}</Text>
                </View>
                <LineChart
                    values={voice.intensity.values}
                    scaleMin={voice.intensity.scaleMin}
                    scaleMax={voice.intensity.scaleMax}
                    height={44}
                    color={PaperInk.INK}
                    strokeWidth={1.6}
                    label={LL.encounterScreen.intensityTitle()}
                />
            </Panel>

            <View style={STYLES.quality} accessibilityRole="button">
                <View style={STYLES.qualityText}>
                    <Text style={STYLES.cardTitle}>{LL.encounterScreen.voiceQuality()}</Text>
                    <Text style={STYLES.footnote}>{LL.encounterScreen.voiceQualityDetail()}</Text>
                </View>
                <ChevronRight size={18} color={PaperInk.CHEVRON} strokeWidth={2.4} />
            </View>

            <View style={STYLES.legend}>
                <Text style={STYLES.footnote}>{LL.encounterScreen.legendBand()}</Text>
                <Text style={STYLES.footnote}>{LL.encounterScreen.legendRecent()}</Text>
                <Text style={STYLES.footnote}>{LL.encounterScreen.legendLevel()}</Text>
                <Text style={STYLES.footnote}>{LL.encounterScreen.legendNeutral()}</Text>
            </View>
        </View>
    );
}

const STYLES = StyleSheet.create({
    axis: { flexDirection: 'row', justifyContent: 'space-between' },
    axisText: { fontSize: 11, color: PaperInk.TEXT_SOFT },
    body: { fontSize: 13, lineHeight: 18, color: PaperInk.INK_PRESSED },
    cardTitle: { fontSize: 15, fontWeight: '600', color: PaperInk.TEXT },
    chartHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
    chartMeta: { fontSize: 13, color: PaperInk.TEXT_MUTED, fontVariant: ['tabular-nums'] },
    chip: {
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 10,
        overflow: 'hidden',
        backgroundColor: PaperInk.CHIP,
        color: PaperInk.INK_PRESSED,
        fontSize: 12,
    },
    chipGood: { backgroundColor: PaperInk.ACCENT_SOFT, color: PaperInk.ACCENT_DEEP, fontWeight: '600' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 4 },
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_MUTED },
    ghost: {
        padding: 14,
        gap: 8,
        borderRadius: 20,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: PaperInk.LINE_STRONG,
        backgroundColor: PaperInk.CHIP,
    },
    ghostLine: { height: 30, borderRadius: 10, backgroundColor: PaperInk.TRACK },
    ghostText: { color: PaperInk.TEXT_SOFT },
    group: { gap: 6 },
    jointPanel: { borderColor: PaperInk.OCHRE_SOFT },
    legend: { gap: 6, paddingHorizontal: 6 },
    quality: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 14,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: PaperInk.LINE,
        backgroundColor: PaperInk.CARD,
    },
    qualityText: { flex: 1, gap: 2 },
    rejected: {
        flexDirection: 'row',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: PaperInk.LINE,
    },
    rejectedHead: { padding: 14, paddingBottom: 8, gap: 2 },
    rejectedText: { flex: 1, gap: 1 },
    rejectedWhat: { fontSize: 14, fontWeight: '600', color: PaperInk.TEXT },
    shift: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 10,
        backgroundColor: PaperInk.OCHRE_WASH,
    },
    shiftDirection: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    shiftLabel: { fontSize: 13, fontWeight: '600', color: PaperInk.OCHRE_INK },
    shiftName: { fontSize: 13, fontWeight: '600', color: PaperInk.TEXT },
    tab: { gap: 10 },
});
