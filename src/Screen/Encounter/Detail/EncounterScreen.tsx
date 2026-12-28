import { Share } from 'lucide-react-native';
import type React from 'react';
import { useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { NavigationBar, RoundIconButton, ScreenFrame, SegmentedControl, Tag, Text } from '@/Components';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import { SubjectColor } from '@/theme/SubjectColor';
import { Tone } from '@/theme/Tone';
import { TypeScale } from '@/theme/TypeScale';
import {
    type EncounterSummaryFormatter,
    EncounterTab,
    type SpeakerTalkTimeline,
    type TranscriptLine,
    type VoiceHistoryView,
    type VoiceReading,
    VoiceReadingVerdict,
} from '@/ViewData';
import { EncounterSummaryTab } from './EncounterSummaryTab';
import { EncounterTranscriptTab } from './EncounterTranscriptTab';
import { EncounterVoiceTab } from './EncounterVoiceTab';

interface Props {
    patientName: string;
    patientKey: string;
    title: string;
    duration: string;
    rank: string | null;
    lines: readonly TranscriptLine[];
    timeline: SpeakerTalkTimeline;
    timingNote: string | null;
    voice: VoiceReading;
    voiceHistory?: VoiceHistoryView | null;
    selectedVoiceKind?: ProsodyMeasureKind | null;
    onSelectVoiceChange?: (kind: ProsodyMeasureKind) => void;
    onCloseVoiceChange?: () => void;
    onOpenVoiceHistory?: () => void;
    summary: EncounterSummaryFormatter | null;
    recoveryNotice?: string | null;
    onGenerateSummary?: () => void;
    selectedTab: EncounterTab;
    focusLineId?: string | null;
    onSelectTab?: (tab: EncounterTab) => void;
    onBack?: () => void;
    onExport?: () => void;
}

/** One encounter: transcript with timing cues, the voice against the patient's habit, and the summary. */
export function EncounterScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const scrollRef = useRef<ScrollViewInstance>(null);
    const nbChanges = props.voice.verdict === VoiceReadingVerdict.Compared ? props.voice.changes.length : 0;
    const subjectColor = SubjectColor.of(props.patientKey);
    const subjectInitial = props.patientName.trim().split(' ').pop()?.charAt(0).toUpperCase() ?? '';
    const banner = nbChanges === 1 ? LL.voiceTab.bannerOne() : LL.voiceTab.bannerMany({ count: nbChanges });

    return (
        <ScreenFrame scrollRef={scrollRef}>
            <NavigationBar
                backLabel={LL.homeScreen.title()}
                onBack={props.onBack}
                trailing={
                    props.onExport === undefined ? null : (
                        <RoundIconButton icon={Share} label={LL.shell.export()} onPress={props.onExport} />
                    )
                }
            />
            <View style={STYLES.heading}>
                <View style={STYLES.tags}>
                    <View style={[STYLES.subject, { backgroundColor: subjectColor.background }]}>
                        <Text style={[STYLES.subjectAvatar, { backgroundColor: subjectColor.foreground }]}>
                            {subjectInitial}
                        </Text>
                        <Text style={[STYLES.subjectName, { color: subjectColor.foreground }]}>
                            {props.patientName}
                        </Text>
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
            {nbChanges > 0 && props.selectedTab === EncounterTab.Transcript ? (
                <Pressable
                    style={({ pressed }) => [STYLES.banner, pressed && STYLES.bannerPressed]}
                    onPress={() => props.onSelectTab?.(EncounterTab.Voice)}
                    accessibilityRole="button"
                >
                    <View style={STYLES.bannerDot} />
                    <Text style={[STYLES.bannerText, STYLES.bannerStrong]}>{banner}</Text>
                </Pressable>
            ) : null}
            <SegmentedControl
                label={LL.encounterScreen.tabsLabel()}
                options={[
                    LL.encounterScreen.tabTranscript(),
                    LL.encounterScreen.tabVoice(),
                    LL.encounterScreen.tabSummary(),
                ]}
                badges={[null, nbChanges > 0 ? String(nbChanges) : null, null]}
                selectedIndex={props.selectedTab}
                onChange={(index) => props.onSelectTab?.(index as EncounterTab)}
            />
            {props.selectedTab === EncounterTab.Transcript ? (
                <View style={STYLES.sheet}>
                    <EncounterTranscriptTab
                        lines={props.lines}
                        timeline={props.timeline}
                        timingNote={props.timingNote}
                        focusLineId={props.focusLineId ?? null}
                        scrollRef={scrollRef}
                    />
                </View>
            ) : props.selectedTab === EncounterTab.Voice ? (
                <EncounterVoiceTab
                    reading={props.voice}
                    selectedKind={props.selectedVoiceKind ?? null}
                    voiceHistory={props.voiceHistory}
                    onSelectChange={props.onSelectVoiceChange}
                    onCloseChange={props.onCloseVoiceChange}
                    onOpenVoiceHistory={props.onOpenVoiceHistory}
                />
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
