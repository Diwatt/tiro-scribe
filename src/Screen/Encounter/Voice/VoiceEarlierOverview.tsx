import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { PaperInk } from '@/theme/PaperInk';
import type { BuildingVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/BuildingVoiceView';
import { VoiceDifferenceRow } from './VoiceDifferenceRow';
import { VoiceHistoryLink } from './VoiceHistoryLink';
import { VoiceLearningCard } from './VoiceLearningCard';
import { VoiceMeasureList } from './VoiceMeasureList';
import { VoiceUnchangedList } from './VoiceUnchangedList';

interface Props {
    view: BuildingVoiceView;
    onSelect?: (kind: ProsodyMeasureKind) => void;
    onOpenVoiceHistory?: () => void;
}

/** Voice tab before the habit exists: the encounter next to the earlier ones, same layout as the compared overview. */
export function VoiceEarlierOverview({ view, onSelect, onOpenVoiceHistory }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.tab}>
            <VoiceLearningCard view={view} onOpenHistory={onOpenVoiceHistory} />
            {view.earlier.differences.length > 0 ? (
                <>
                    <SectionLabel label={LL.voiceTab.differencesSection()} />
                    {view.earlier.differences.map((difference) => (
                        <VoiceDifferenceRow
                            key={difference.kind}
                            difference={difference}
                            onPress={() => onSelect?.(difference.kind)}
                        />
                    ))}
                </>
            ) : null}
            {view.earlier.alikeAspects.length > 0 ? (
                <>
                    <SectionLabel label={LL.voiceTab.alikeSection()} />
                    <VoiceUnchangedList aspects={view.earlier.alikeAspects} onSelect={onSelect} />
                </>
            ) : null}
            <VoiceMeasureList measures={view.measures} />
            <VoiceHistoryLink onPress={onOpenVoiceHistory} />
            {view.footnote === null ? null : <Text style={STYLES.footnote}>{view.footnote}</Text>}
        </View>
    );
}

const STYLES = StyleSheet.create({
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_SOFT, paddingHorizontal: 6 },
    tab: { gap: 12 },
});
