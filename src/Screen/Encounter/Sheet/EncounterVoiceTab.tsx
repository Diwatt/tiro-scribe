import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { VoiceAspectExplanation } from '@/Screen/Voice/VoiceAspectExplanation';
import { VoiceComparisonVerdict } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonVerdict';
import type { VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceChangeExplanation } from '../Voice/VoiceChangeExplanation';
import { VoiceComparedOverview } from '../Voice/VoiceComparedOverview';
import { VoiceEarlierOverview } from '../Voice/VoiceEarlierOverview';
import { VoiceHistoryLink } from '../Voice/VoiceHistoryLink';
import { VoiceMeasureList } from '../Voice/VoiceMeasureList';
import { VoiceStateCard } from '../Voice/VoiceStateCard';

interface Props {
    view: VoiceComparisonView;
    selectedKind: ProsodyMeasureKind | null;
    voiceHistory?: VoiceHistoryView | null;
    onSelectChange?: (kind: ProsodyMeasureKind) => void;
    onCloseChange?: () => void;
    onOpenVoiceHistory?: () => void;
    onOpenTranscript?: (startMs: number) => void;
}

/** Voice tab: the verdict picks the content, and one opened change or aspect replaces the overview. */
export function EncounterVoiceTab({
    view,
    selectedKind,
    voiceHistory,
    onSelectChange,
    onCloseChange,
    onOpenVoiceHistory,
    onOpenTranscript,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();
    if (view.verdict === VoiceComparisonVerdict.Unavailable || view.verdict === VoiceComparisonVerdict.Processing) {
        return <VoiceStateCard view={view} />;
    }
    if (view.verdict === VoiceComparisonVerdict.Building) {
        const aspect = selectedKind === null ? null : (voiceHistory?.findAspectByMeasure(selectedKind) ?? null);

        return aspect === null ? (
            <VoiceEarlierOverview view={view} onSelect={onSelectChange} onOpenVoiceHistory={onOpenVoiceHistory} />
        ) : (
            <VoiceAspectExplanation aspect={aspect} backLabel={LL.voiceTab.detailBack()} onBack={onCloseChange} />
        );
    }
    if (view.verdict === VoiceComparisonVerdict.NotComparable) {
        return (
            <View style={STYLES.tab}>
                <VoiceStateCard view={view} />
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
                historyMeasure={voiceHistory?.getMeasure(selected.heading.kind) ?? null}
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
