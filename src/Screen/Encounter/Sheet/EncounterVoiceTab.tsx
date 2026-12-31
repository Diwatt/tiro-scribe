import type React from 'react';
import { StyleSheet, View } from 'react-native';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceChangeExplanation } from '../Voice/VoiceChangeExplanation';
import { VoiceComparedOverview } from '../Voice/VoiceComparedOverview';
import { VoiceHistoryLink } from '../Voice/VoiceHistoryLink';
import { VoiceLearningCard } from '../Voice/VoiceLearningCard';
import { VoiceMeasureList } from '../Voice/VoiceMeasureList';
import { VoiceMeasureScaleList } from '../Voice/VoiceMeasureScaleList';
import { VoiceStateCard } from '../Voice/VoiceStateCard';

interface Props {
    view: VoiceComparisonView;
    selectedKind: ProsodyMeasureKind | null;
    voiceHistory?: VoiceHistoryView | null;
    onSelectChange?: (kind: ProsodyMeasureKind) => void;
    onCloseChange?: () => void;
    onOpenVoiceHistory?: () => void;
    onOpenTranscript?: () => void;
}

/** Voice tab: the verdict picks the content, and one opened change replaces the overview. */
export function EncounterVoiceTab({
    view,
    selectedKind,
    voiceHistory,
    onSelectChange,
    onCloseChange,
    onOpenVoiceHistory,
    onOpenTranscript,
}: Props): React.JSX.Element {
    if (view.verdict === VoiceComparisonVerdict.Unavailable || view.verdict === VoiceComparisonVerdict.Processing) {
        return <VoiceStateCard view={view} />;
    }
    if (view.verdict !== VoiceComparisonVerdict.Compared) {
        return (
            <View style={STYLES.tab}>
                {view.verdict === VoiceComparisonVerdict.Building ? (
                    <>
                        <VoiceLearningCard view={view} onOpenHistory={onOpenVoiceHistory} />
                        <VoiceMeasureScaleList scales={view.scales} previousLabel={view.previousLabel} />
                    </>
                ) : (
                    <VoiceStateCard view={view} />
                )}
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
                historyMeasure={voiceHistory?.getMeasure(selected.kind) ?? null}
                onOpenHistory={onOpenVoiceHistory}
                onOpenTranscript={onOpenTranscript}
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
