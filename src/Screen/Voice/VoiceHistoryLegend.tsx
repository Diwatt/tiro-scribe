import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalization } from '@/Localization';
import { PointTone } from '@/ViewModel/Voice/History/Value/PointTone';
import { VoiceHistoryLegendItem } from './VoiceHistoryLegendItem';

interface Props {
    usualLabel: string;
    tones: readonly PointTone[];
    hasCurrentEncounter?: boolean;
}

/** The dot meanings, only for the dots actually drawn. */
export function VoiceHistoryLegend({ usualLabel, tones, hasCurrentEncounter = false }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.legend}>
            {tones.includes(PointTone.Usual) ? (
                <VoiceHistoryLegendItem label={usualLabel} tone={PointTone.Usual} />
            ) : null}
            {tones.includes(PointTone.Different) ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendDifferent()} tone={PointTone.Different} />
            ) : null}
            {tones.includes(PointTone.Changed) ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendChanged()} tone={PointTone.Changed} />
            ) : null}
            {tones.includes(PointTone.Excluded) ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendExcluded()} tone={PointTone.Excluded} />
            ) : null}
            {hasCurrentEncounter ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendCurrent()} tone={null} />
            ) : null}
        </View>
    );
}

const STYLES = StyleSheet.create({
    legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
});
