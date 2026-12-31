import { Share } from 'lucide-react-native';
import type React from 'react';
import { useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { NavigationBar, RoundIconButton, ScreenFrame, SegmentedControl } from '@/Components';
import { useLocalization } from '@/Localization';
import type { ProsodyMeasureKind } from '@/Pipeline';
import { Metric } from '@/theme/Metric';
import { PaperInk } from '@/theme/PaperInk';
import type { ProgressLine } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import type { EncounterSheetView } from '@/ViewModel/Encounter/Sheet/Value/EncounterSheetView';
import { EncounterTab } from '@/ViewModel/Encounter/Sheet/Value/EncounterTab';
import { EncounterHeading } from './EncounterHeading';
import { EncounterNoteRow } from './EncounterNoteRow';
import { EncounterProgressBanner } from './EncounterProgressBanner';
import { EncounterSummaryTab } from './EncounterSummaryTab';
import { EncounterTranscriptTab } from './EncounterTranscriptTab';
import { EncounterVoiceChangesBanner } from './EncounterVoiceChangesBanner';
import { EncounterVoiceTab } from './EncounterVoiceTab';

interface Props {
    view: EncounterSheetView;
    selectedTab: EncounterTab;
    selectedVoiceKind: ProsodyMeasureKind | null;
    onSelectTab?: (tab: EncounterTab) => void;
    onSelectVoiceKind?: (kind: ProsodyMeasureKind) => void;
    onCloseVoiceChange?: () => void;
    onOpenVoiceHistory?: () => void;
    onOpenPatient?: () => void;
    onGenerateSummary?: () => void;
    onOpenProgressLine?: (line: ProgressLine) => void;
    onBack?: () => void;
    onExport?: () => void;
    onOpenNotes?: () => void;
}

/** One encounter: transcript with timing cues, the voice against the patient's habit, and the summary. */
export function EncounterScreen(props: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const scrollRef = useRef<ScrollViewInstance>(null);
    const view = props.view;

    return (
        <ScreenFrame scrollRef={scrollRef}>
            <NavigationBar
                backLabel={LL.homeScreen.title()}
                onBack={props.onBack}
                trailing={
                    view.canExport ? (
                        <RoundIconButton icon={Share} label={LL.shell.export()} onPress={props.onExport} />
                    ) : null
                }
            />
            <EncounterHeading
                patientName={view.heading.patientName}
                patientKey={view.heading.patientKey}
                patientInitial={view.heading.patientInitial}
                patientActionLabel={view.heading.patientActionLabel}
                title={view.heading.title}
                duration={view.heading.duration}
                rank={view.heading.rank}
                deviceTag={view.heading.deviceTag}
                recoveryNotice={view.heading.recoveryNotice}
                onOpenPatient={props.onOpenPatient}
            />
            {view.progressLine === null ? (
                <EncounterVoiceChangesBanner
                    label={view.voiceChangesBanner}
                    isVisible={props.selectedTab === EncounterTab.Transcript}
                    onPress={() => props.onSelectTab?.(EncounterTab.Voice)}
                />
            ) : (
                <EncounterProgressBanner line={view.progressLine} onPress={props.onOpenProgressLine} />
            )}
            <SegmentedControl
                label={LL.encounterScreen.tabsLabel()}
                options={[
                    LL.encounterScreen.tabTranscript(),
                    LL.encounterScreen.tabVoice(),
                    LL.encounterScreen.tabSummary(),
                ]}
                badges={[null, view.voiceTab.badge, null]}
                notReady={[null, view.voiceTab.notReady, view.summaryTab.notReady]}
                selectedIndex={props.selectedTab}
                onChange={(index) => props.onSelectTab?.(index as EncounterTab)}
            />
            {props.selectedTab === EncounterTab.Transcript ? (
                <View style={STYLES.sheet}>
                    <EncounterTranscriptTab
                        lines={view.transcriptTab.lines}
                        timeline={view.transcriptTab.timeline}
                        timingNote={view.transcriptTab.timingNote}
                        focusLineId={view.transcriptTab.focusLineId}
                        scrollRef={scrollRef}
                        patientKey={view.heading.patientKey}
                        patientName={view.heading.patientName}
                    />
                </View>
            ) : props.selectedTab === EncounterTab.Voice ? (
                <EncounterVoiceTab
                    view={view.voiceTab.comparison}
                    selectedKind={props.selectedVoiceKind}
                    voiceHistory={view.voiceTab.history}
                    onSelectChange={props.onSelectVoiceKind}
                    onCloseChange={props.onCloseVoiceChange}
                    onOpenTranscript={() => props.onSelectTab?.(EncounterTab.Transcript)}
                    onOpenVoiceHistory={view.voiceTab.canOpenVoiceHistory ? props.onOpenVoiceHistory : undefined}
                />
            ) : (
                <View style={STYLES.sheet}>
                    <EncounterSummaryTab summary={view.summaryTab.summary} onGenerate={props.onGenerateSummary} />
                    {view.summaryTab.hasNoteRow ? <EncounterNoteRow onPress={props.onOpenNotes} /> : null}
                </View>
            )}
        </ScreenFrame>
    );
}

const STYLES = StyleSheet.create({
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
});
