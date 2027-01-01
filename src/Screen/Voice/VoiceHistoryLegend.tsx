import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalization } from '@/Localization';
import { VoiceHistoryTone } from '@/ViewModel/Voice/History/Value/VoiceHistoryTone';
import { VoiceHistoryLegendItem } from './VoiceHistoryLegendItem';

interface Props {
    usualLabel: string;
    tones: readonly VoiceHistoryTone[];
    hasCurrentEncounter?: boolean;
}

/** The dot meanings, only for the dots actually drawn. */
export function VoiceHistoryLegend({ usualLabel, tones, hasCurrentEncounter = false }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.legend}>
            {tones.includes(VoiceHistoryTone.Usual) ? (
                <VoiceHistoryLegendItem label={usualLabel} tone={VoiceHistoryTone.Usual} />
            ) : null}
            {tones.includes(VoiceHistoryTone.Different) ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendDifferent()} tone={VoiceHistoryTone.Different} />
            ) : null}
            {tones.includes(VoiceHistoryTone.Changed) ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendChanged()} tone={VoiceHistoryTone.Changed} />
            ) : null}
            {tones.includes(VoiceHistoryTone.Excluded) ? (
                <VoiceHistoryLegendItem label={LL.voiceHistory.legendExcluded()} tone={VoiceHistoryTone.Excluded} />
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
