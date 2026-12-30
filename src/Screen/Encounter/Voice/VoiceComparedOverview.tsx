import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import type { ComparedVoiceView } from '@/ViewModel/Encounter/Sheet/Voice/Value/ComparedVoiceView';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceChangeRow } from './VoiceChangeRow';
import { VoiceHeadlineCard } from './VoiceHeadlineCard';
import { VoiceHistoryLink } from './VoiceHistoryLink';
import { VoiceMeasureList } from './VoiceMeasureList';
import { VoiceSessionCurveList } from './VoiceSessionCurveList';
import { VoiceUsualList } from './VoiceUsualList';

interface Props {
    view: ComparedVoiceView;
    onSelectChange?: (kind: ProsodyMeasureKind) => void;
    onOpenVoiceHistory?: () => void;
}

/** Voice tab against the patient's habit: the headline, the changes, the usual aspects, the encounter curves and the raw figures. */
export function VoiceComparedOverview({ view, onSelectChange, onOpenVoiceHistory }: Props): React.JSX.Element {
    const { LL } = useLocalization();

    return (
        <View style={STYLES.tab}>
            <VoiceHeadlineCard view={view} />
            {view.hasChanges() ? (
                <>
                    <SectionLabel label={LL.voiceTab.changesSection()} />
                    {view.changes.map((change) => (
                        <VoiceChangeRow
                            key={change.kind}
                            change={change}
                            onPress={() => onSelectChange?.(change.kind)}
                        />
                    ))}
                </>
            ) : null}
            {view.usualAspects.length > 0 ? (
                <>
                    <SectionLabel label={LL.voiceTab.usualSection()} />
                    <VoiceUsualList aspects={view.usualAspects} />
                </>
            ) : null}
            <VoiceSessionCurveList curves={view.curves} />
            <VoiceMeasureList measures={view.measures} />
            <Text style={STYLES.footnote}>{LL.voiceTab.footnote({ count: view.nbHabitEncounters })}</Text>
            <VoiceHistoryLink onPress={onOpenVoiceHistory} />
        </View>
    );
}

const STYLES = StyleSheet.create({
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_SOFT, paddingHorizontal: 6 },
    tab: { gap: 12 },
});
