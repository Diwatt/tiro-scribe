import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { SectionLabel, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { type VoiceReading, VoiceReadingVerdict } from '@/Screen/Display';
import { PaperInk } from '@/theme/PaperInk';
import { VoiceChangeExplanation } from '../Voice/VoiceChangeExplanation';
import { VoiceChangeRow } from '../Voice/VoiceChangeRow';
import { VoiceHeadlineCard } from '../Voice/VoiceHeadlineCard';
import { VoiceMeasureList } from '../Voice/VoiceMeasureList';
import { VoiceRegistryList } from '../Voice/VoiceRegistryList';
import { VoiceSessionCurveList } from '../Voice/VoiceSessionCurveList';
import { VoiceStateCard } from '../Voice/VoiceStateCard';
import { VoiceUsualList } from '../Voice/VoiceUsualList';

interface Props {
    reading: VoiceReading;
    selectedKind: ProsodyMeasureKind | null;
    onSelectChange?: (kind: ProsodyMeasureKind) => void;
    onCloseChange?: () => void;
}

/** Voice tab: one sentence first, then what changes with a small figure, then what stays usual, the encounter's curves and the raw figures on demand; a change opens its explanation. */
export function EncounterVoiceTab({ reading, selectedKind, onSelectChange, onCloseChange }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    if (reading.verdict === VoiceReadingVerdict.Unavailable || reading.verdict === VoiceReadingVerdict.Processing) {
        return <VoiceStateCard reading={reading} />;
    }
    if (reading.verdict !== VoiceReadingVerdict.Compared) {
        return (
            <View style={STYLES.tab}>
                <VoiceStateCard reading={reading} />
                <VoiceSessionCurveList curves={reading.curves} />
                <VoiceRegistryList distribution={reading.voiceRegistries} />
                <VoiceMeasureList measures={reading.measures} />
            </View>
        );
    }
    const selected = selectedKind === null ? null : reading.findChange(selectedKind);
    if (selected !== null) {
        return <VoiceChangeExplanation change={selected} reading={reading} onBack={onCloseChange} />;
    }

    return (
        <View style={STYLES.tab}>
            <VoiceHeadlineCard reading={reading} />
            {reading.hasChanges() ? (
                <>
                    <SectionLabel label={LL.voiceTab.changesSection()} />
                    {reading.changes.map((change) => (
                        <VoiceChangeRow
                            key={change.kind}
                            change={change}
                            onPress={() => onSelectChange?.(change.kind)}
                        />
                    ))}
                </>
            ) : null}
            {reading.usualAspects.length > 0 ? (
                <>
                    <SectionLabel label={LL.voiceTab.usualSection()} />
                    <VoiceUsualList aspects={reading.usualAspects} />
                </>
            ) : null}
            <VoiceSessionCurveList curves={reading.curves} />
            <VoiceRegistryList distribution={reading.voiceRegistries} />
            <VoiceMeasureList measures={reading.measures} />
            <Text style={STYLES.footnote}>{LL.voiceTab.footnote({ count: reading.nbHabitEncounters })}</Text>
        </View>
    );
}

const STYLES = StyleSheet.create({
    footnote: { fontSize: 12, lineHeight: 17, color: PaperInk.TEXT_SOFT, paddingHorizontal: 6 },
    tab: { gap: 12 },
});
