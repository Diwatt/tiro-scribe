import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { Panel, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import type { MeasureScaleView } from '@/ViewModel/Encounter/Sheet/Voice/Value/MeasureScaleView';
import { VoiceMeasureScaleRow } from './VoiceMeasureScaleRow';

interface Props {
    scales: readonly MeasureScaleView[];
    previousLabel: string;
}

/** This encounter next to the earlier ones, without figure nor word of change. */
export function VoiceMeasureScaleList({ scales, previousLabel }: Props): React.JSX.Element | null {
    const { LL } = useLocalization();
    if (scales.length === 0) {
        return null;
    }

    return (
        <>
            <SectionLabel label={LL.voiceTab.scalesSection()} />
            <Panel isPadded={false}>
                {scales.map((scale, index) => (
                    <VoiceMeasureScaleRow key={scale.kind} scale={scale} isDivided={index > 0} />
                ))}
                <View style={STYLES.legend}>
                    <View style={[STYLES.dot, STYLES.currentDot]} />
                    <Text style={STYLES.label}>{LL.voiceTab.scaleCurrent()}</Text>
                    <View style={[STYLES.dot, STYLES.previousDot]} />
                    <Text style={STYLES.label}>{previousLabel}</Text>
                </View>
            </Panel>
        </>
    );
}

const STYLES = StyleSheet.create({
    currentDot: { width: 12, height: 12, backgroundColor: PaperInk.INK },
    dot: { borderRadius: 6 },
    label: { fontSize: 12, color: PaperInk.TEXT_MUTED, marginRight: 10 },
    legend: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 12,
        paddingHorizontal: 18,
        borderTopWidth: 1,
        borderTopColor: PaperInk.LINE,
    },
    previousDot: { width: 9, height: 9, backgroundColor: PaperInk.VOICE_EARLIER },
});
