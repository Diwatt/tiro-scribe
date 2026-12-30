import type React from 'react';
import { StyleSheet, View } from 'react-native';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceChangeExplanation } from '../Voice/VoiceChangeExplanation';
import { VoiceComparedOverview } from '../Voice/VoiceComparedOverview';
import { VoiceHistoryLink } from '../Voice/VoiceHistoryLink';
import { VoiceMeasureList } from '../Voice/VoiceMeasureList';
import { VoiceSessionCurveList } from '../Voice/VoiceSessionCurveList';
import { VoiceStateCard } from '../Voice/VoiceStateCard';

interface Props {
    view: VoiceComparisonView;
    selectedKind: ProsodyMeasureKind | null;
    voiceHistory?: VoiceHistoryView | null;
    onSelectChange?: (kind: ProsodyMeasureKind) => void;
    onCloseChange?: () => void;
    onOpenVoiceHistory?: () => void;
}

/** Voice tab: the verdict picks the content, and one opened change replaces the overview. */
export function EncounterVoiceTab({
    view,
    selectedKind,
    voiceHistory,
    onSelectChange,
    onCloseChange,
    onOpenVoiceHistory,
}: Props): React.JSX.Element {
    if (view.verdict === VoiceComparisonVerdict.Unavailable || view.verdict === VoiceComparisonVerdict.Processing) {
        return <VoiceStateCard view={view} />;
    }
    if (view.verdict !== VoiceComparisonVerdict.Compared) {
        return (
            <View style={STYLES.tab}>
                <VoiceStateCard view={view} />
                <VoiceSessionCurveList curves={view.curves} />
                <VoiceMeasureList measures={view.measures} />
                <VoiceHistoryLink onPress={onOpenVoiceHistory} />
            </View>
        );
    }
    const selected = selectedKind === null ? null : view.findChange(selectedKind);
    if (selected !== null) {
        return (
            <VoiceChangeExplanation
                change={selected}
                view={view}
                historyMeasure={voiceHistory?.getMeasure(selected.kind) ?? null}
                onOpenHistory={onOpenVoiceHistory}
                onBack={onCloseChange}
            />
        );
    }

    return (
        <VoiceComparedOverview
            view={view}
            onSelectChange={onSelectChange}
            onOpenVoiceHistory={onOpenVoiceHistory}
        />
    );
}

const STYLES = StyleSheet.create({
    tab: { gap: 12 },
});
