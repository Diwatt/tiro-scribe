import type React from 'react';
import { StyleSheet, View } from 'react-native';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { type VoiceHistoryView, type VoiceReading, VoiceReadingVerdict } from '@/Screen/Display';
import { VoiceChangeExplanation } from '../Voice/VoiceChangeExplanation';
import { VoiceComparedOverview } from '../Voice/VoiceComparedOverview';
import { VoiceHistoryLink } from '../Voice/VoiceHistoryLink';
import { VoiceMeasureList } from '../Voice/VoiceMeasureList';
import { VoiceSessionCurveList } from '../Voice/VoiceSessionCurveList';
import { VoiceStateCard } from '../Voice/VoiceStateCard';

interface Props {
    reading: VoiceReading;
    selectedKind: ProsodyMeasureKind | null;
    voiceHistory?: VoiceHistoryView | null;
    onSelectChange?: (kind: ProsodyMeasureKind) => void;
    onCloseChange?: () => void;
    onOpenVoiceHistory?: () => void;
}

/** Voice tab: the verdict picks the content, and one opened change replaces the overview. */
export function EncounterVoiceTab({
    reading,
    selectedKind,
    voiceHistory,
    onSelectChange,
    onCloseChange,
    onOpenVoiceHistory,
}: Props): React.JSX.Element {
    if (reading.verdict === VoiceReadingVerdict.Unavailable || reading.verdict === VoiceReadingVerdict.Processing) {
        return <VoiceStateCard reading={reading} />;
    }
    if (reading.verdict !== VoiceReadingVerdict.Compared) {
        return (
            <View style={STYLES.tab}>
                <VoiceStateCard reading={reading} />
                <VoiceSessionCurveList curves={reading.curves} />
                <VoiceMeasureList measures={reading.measures} />
                <VoiceHistoryLink onPress={onOpenVoiceHistory} />
            </View>
        );
    }
    const selected = selectedKind === null ? null : reading.findChange(selectedKind);
    if (selected !== null) {
        return (
            <VoiceChangeExplanation
                change={selected}
                reading={reading}
                historyMeasure={voiceHistory?.getMeasureOf(selected.kind) ?? null}
                onOpenHistory={onOpenVoiceHistory}
                onBack={onCloseChange}
            />
        );
    }

    return (
        <VoiceComparedOverview
            reading={reading}
            onSelectChange={onSelectChange}
            onOpenVoiceHistory={onOpenVoiceHistory}
        />
    );
}

const STYLES = StyleSheet.create({
    tab: { gap: 12 },
});
