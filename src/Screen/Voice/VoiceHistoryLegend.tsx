import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalization } from '@/Localization';
import { VoiceHistoryLegendItem } from './VoiceHistoryLegendItem';
import { VoiceHistoryLegendKind } from './VoiceHistoryLegendKind';

/** The four dot meanings of a voice history chart. */
export function VoiceHistoryLegend(): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.legend}>
            <VoiceHistoryLegendItem label={LL.voiceHistory.legendUsual()} kind={VoiceHistoryLegendKind.Usual} />
            <VoiceHistoryLegendItem label={LL.voiceHistory.legendChanged()} kind={VoiceHistoryLegendKind.Changed} />
            <VoiceHistoryLegendItem label={LL.voiceHistory.legendExcluded()} kind={VoiceHistoryLegendKind.Excluded} />
            <VoiceHistoryLegendItem label={LL.voiceHistory.legendCurrent()} kind={VoiceHistoryLegendKind.Current} />
        </View>
    );
}

const STYLES = StyleSheet.create({
    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingTop: 2 },
});
