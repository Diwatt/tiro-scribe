import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { GroupedList, NavigationBar, ScreenFrame, SectionLabel, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import { PaperInk } from '@/theme/PaperInk';
import { TypeScale } from '@/theme/TypeScale';
import type { VoiceAspect } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceAspect';
import type { VoiceHistoryView } from '@/ViewModel/Voice/History/Value/VoiceHistoryView';
import { VoiceAspectSummary } from './VoiceAspectSummary';
import { VoiceAspectScreen } from './VoiceAspectScreen';
import { VoiceHistoryHeadlineCard } from './VoiceHistoryHeadlineCard';
import { VoiceHistoryTimeline } from './VoiceHistoryTimeline';

interface Props {
    view: VoiceHistoryView;
    selectedAspect: VoiceAspect | null;
    onOpenAspect?: (aspect: VoiceAspect) => void;
    onOpenEncounter?: (encounterId: string) => void;
    onBack?: () => void;
}

/** "Their voice over time": one sentence, one dot per encounter, then one row per aspect; an opened aspect takes the screen. */
export function VoiceHistoryScreen({
    view,
    selectedAspect,
    onOpenAspect,
    onOpenEncounter,
    onBack,
}: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const openedAspect = selectedAspect === null ? null : view.findAspect(selectedAspect);
    if (openedAspect !== null) {
        return <VoiceAspectScreen aspect={openedAspect} onOpenEncounter={onOpenEncounter} onBack={onBack} />;
    }

    return (
        <ScreenFrame>
            <NavigationBar backLabel={view.heading.title} onBack={onBack} />
            <View style={STYLES.heading}>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {LL.voiceHistory.open()}
                </Text>
                <Text style={TypeScale.CAPTION}>{view.heading.subtitle}</Text>
            </View>
            {view.hasSessions() ? (
                <>
                    <VoiceHistoryHeadlineCard view={view} />
                    <SectionLabel label={LL.voiceHistory.sessionsSection()} />
                    <VoiceHistoryTimeline timeline={view.timeline} />
                    <SectionLabel label={LL.voiceHistory.aspectsSection()} />
                    <GroupedList>
                        {view.aspects.map((aspect) => (
                            <VoiceAspectSummary
                                key={aspect.aspect}
                                aspect={aspect}
                                onPress={() => onOpenAspect?.(aspect.aspect)}
                            />
                        ))}
                    </GroupedList>
                </>
            ) : null}
            {view.footnote === null ? null : <Text style={STYLES.footnote}>{view.footnote}</Text>}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    footnote: { fontSize: 12, lineHeight: 18, color: PaperInk.TEXT_SOFT, paddingHorizontal: 6 },
    heading: { gap: 4, paddingHorizontal: 4 },
    title: { fontWeight: '800' },
});
