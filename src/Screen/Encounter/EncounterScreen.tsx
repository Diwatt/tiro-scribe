import { Search, Share } from 'lucide-react-native';
import type React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { NavigationBar, RoundIconButton, ScreenFrame, SegmentedControl, Tag, Text } from '@/Components/Kit';
import { useLocalization } from '@/Localization';
import { EncounterTab, type EncounterSummaryDisplay, type EncounterVoice, type SpeakerTalkTimeline, type TranscriptLine } from '@/Screen/Display';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import { EncounterSummaryTab } from './EncounterSummaryTab';
import { EncounterTranscriptTab } from './EncounterTranscriptTab';
import { EncounterVoiceTab } from './EncounterVoiceTab';

interface Props {
    patientName: string;
    title: string;
    duration: string;
    rank: string | null;
    lines: readonly TranscriptLine[];
    timeline: SpeakerTalkTimeline;
    voice: EncounterVoice;
    summary: EncounterSummaryDisplay | null;
    recoveryNotice?: string | null;
    onGenerateSummary?: () => void;
    selectedTab: EncounterTab;
    onSelectTab?: (tab: EncounterTab) => void;
    onBack?: () => void;
    onSearch?: () => void;
    onExport?: () => void;
}

/** One encounter: transcript with timing cues, and the voice compared with the patient's habit. */
export function EncounterScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const nbOut = props.voice.getNbOutOfHabit();
    const nbPersistent = props.voice.getNbPersistent();
    const subjectColor = SubjectColor.of(props.patientName);
    const subjectInitial = props.patientName.trim().split(' ').pop()?.charAt(0).toUpperCase() ?? '';
    const summary =
        nbOut === 1 ? LL.encounterScreen.outOfHabitOne() : LL.encounterScreen.outOfHabitMany({ count: nbOut });

    return (
        <ScreenFrame>
            <NavigationBar
                backLabel={LL.homeScreen.title()}
                onBack={props.onBack}
                trailing={
                    <>
                        <RoundIconButton icon={Search} label={LL.shell.search()} onPress={props.onSearch} />
                        <RoundIconButton icon={Share} label={LL.shell.export()} onPress={props.onExport} />
                    </>
                }
            />
            <View style={STYLES.heading}>
                <View style={STYLES.tags}>
                    <View style={[STYLES.subject, { backgroundColor: subjectColor.background }]}>
                        <Text style={[STYLES.subjectAvatar, { backgroundColor: subjectColor.foreground }]}>
                            {subjectInitial}
                        </Text>
                        <Text style={[STYLES.subjectName, { color: subjectColor.foreground }]}>{props.patientName}</Text>
                    </View>
                    {props.rank ? <Text style={TypeScale.CAPTION}>{props.rank}</Text> : null}
                </View>
                <Text style={[TypeScale.TITLE, STYLES.title]} accessibilityRole="header">
                    {props.title}
                </Text>
                <View style={STYLES.meta}>
                    <Text style={TypeScale.CAPTION}>{`${props.duration} ·`}</Text>
                    <Tag label={LL.encounterScreen.processedOnDevice()} tone={Tone.Privacy} />
                </View>
                {props.recoveryNotice != null ? <Text style={TypeScale.CAPTION}>{props.recoveryNotice}</Text> : null}
            </View>
            {nbOut > 0 && props.selectedTab === EncounterTab.Transcript ? (
                <Pressable
                    style={({ pressed }) => [STYLES.banner, pressed && STYLES.bannerPressed]}
                    onPress={() => props.onSelectTab?.(EncounterTab.Voice)}
                    accessibilityRole="button"
                >
                    <View style={STYLES.bannerDot} />
                    <Text style={STYLES.bannerText}>
                        <Text style={STYLES.bannerStrong}>{summary}</Text>
                        {nbPersistent > 0 ? ` · ${LL.encounterScreen.persistent({ count: nbPersistent })}` : ''}
                    </Text>
                </Pressable>
            ) : null}
            <SegmentedControl
                label={LL.encounterScreen.tabsLabel()}
                options={[
                    LL.encounterScreen.tabTranscript(),
                    LL.encounterScreen.tabVoice(),
                    LL.encounterScreen.tabSummary(),
                ]}
                badges={[null, nbOut > 0 ? String(nbOut) : null, null]}
                selectedIndex={props.selectedTab}
                onChange={(index) => props.onSelectTab?.(index as EncounterTab)}
            />
            {props.selectedTab === EncounterTab.Transcript ? (
                <View style={STYLES.sheet}>
                    <EncounterTranscriptTab lines={props.lines} timeline={props.timeline} />
                </View>
            ) : props.selectedTab === EncounterTab.Voice ? (
                <EncounterVoiceTab voice={props.voice} />
            ) : (
                <View style={STYLES.sheet}>
                    <EncounterSummaryTab summary={props.summary} onGenerate={props.onGenerateSummary} />
                </View>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: PaperInk.OCHRE_SOFT,
    },
    bannerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: PaperInk.OCHRE },
    bannerPressed: { opacity: 0.7 },
    bannerStrong: { fontWeight: '700' },
    bannerText: { flex: 1, fontSize: 13, lineHeight: 18, color: PaperInk.OCHRE_INK },
    heading: { gap: 5, paddingHorizontal: 4 },
    meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    sheet: {
        flexGrow: 1,
        marginHorizontal: -Metric.GUTTER,
        paddingHorizontal: Metric.GUTTER,
        paddingTop: 18,
        borderTopLeftRadius: 32,
        borderTopRightRadius: 32,
        backgroundColor: PaperInk.CARD,
        shadowColor: PaperInk.INK,
        shadowOpacity: 0.06,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: -6 },
        elevation: 2,
    },
    subject: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 3,
        paddingLeft: 3,
        paddingRight: 10,
        borderRadius: 14,
    },
    subjectAvatar: {
        width: 22,
        height: 22,
        borderRadius: 11,
        overflow: 'hidden',
        fontSize: 11,
        fontWeight: '700',
        lineHeight: 22,
        textAlign: 'center',
        color: PaperInk.WHITE,
    },
    subjectName: { fontSize: 13, fontWeight: '700' },
    tags: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontWeight: '800' },
});
