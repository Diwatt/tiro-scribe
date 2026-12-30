import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { BarChart, LineChart, SectionLabel } from '@/Components';
import { useLocalization } from '@/Localization';
import { ProsodyMeasureKind } from '@/Pipeline';
import type { VoiceSessionCurves } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceSessionCurves';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceCurveCard } from './VoiceCurveCard';
import { VoiceWording } from '@/ViewModel/Encounter/Sheet/Voice/VoiceWording';

interface Props {
    curves: VoiceSessionCurves;
}

/** The encounter over time: pitch and volume per minute, articulation per five minutes, with the habit band when known. */
export function VoiceSessionCurveList({ curves }: Props): React.JSX.Element | null {
    const { LL, locale } = useLocalization();
    if (curves.isEmpty()) {
        return null;
    }
    const { pitch, articulation, intensity } = curves;

    return (
        <View style={STYLES.list}>
            <SectionLabel label={LL.voiceTab.curvesSection()} />
            {pitch.values.length > 1 ? (
                <VoiceCurveCard
                    title={LL.voiceTab.curvePitch()}
                    meta={LL.voiceTab.curveMedian({
                        value: VoiceWording.formatValue(ProsodyMeasureKind.MedianPitch, pitch.getMedian(), locale),
                        unit: VoiceWording.getUnit(LL, ProsodyMeasureKind.MedianPitch),
                    })}
                    durationMinutes={curves.durationMinutes}
                    midMinutes={curves.getAxisMidMinutes()}
                    footnote={pitch.hasBand() ? LL.voiceTab.curveBand() : undefined}
                >
                    <LineChart
                        values={pitch.values}
                        bandLows={pitch.bandLows}
                        bandHighs={pitch.bandHighs}
                        scaleMin={pitch.scaleMin}
                        scaleMax={pitch.scaleMax}
                        height={96}
                        label={LL.voiceTab.curvePitch()}
                    />
                </VoiceCurveCard>
            ) : null}
            {articulation.values.length > 0 ? (
                <VoiceCurveCard
                    title={LL.voiceTab.curvePace()}
                    meta={LL.voiceTab.curveMedian({
                        value: VoiceWording.formatValue(
                            ProsodyMeasureKind.ArticulationRate,
                            articulation.getMedian(),
                            locale,
                        ),
                        unit: VoiceWording.getUnit(LL, ProsodyMeasureKind.ArticulationRate),
                    })}
                    durationMinutes={curves.durationMinutes}
                    midMinutes={curves.getAxisMidMinutes()}
                >
                    <BarChart
                        values={articulation.values}
                        scaleMax={articulation.scaleMax}
                        height={56}
                        label={LL.voiceTab.curvePace()}
                    />
                </VoiceCurveCard>
            ) : null}
            {intensity.values.length > 1 ? (
                <VoiceCurveCard
                    title={LL.voiceTab.curveVolume()}
                    meta={LL.voiceTab.curveRelative()}
                    durationMinutes={curves.durationMinutes}
                    midMinutes={curves.getAxisMidMinutes()}
                >
                    <LineChart
                        values={intensity.values}
                        scaleMin={intensity.scaleMin}
                        scaleMax={intensity.scaleMax}
                        height={44}
                        color={PaperInk.INK}
                        strokeWidth={1.6}
                        label={LL.voiceTab.curveVolume()}
                    />
                </VoiceCurveCard>
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    list: { gap: 10 },
});
