import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { useState } from 'react';
import { EncounterScreen } from '../../src/Screen/Encounter/Sheet/EncounterScreen';
import { EncounterSample } from '../Fixture/EncounterSample';
import { RecordingLayout } from '../../src/Screen/Encounter/Recording/RecordingLayout';
import { EncounterSavedScreen } from '../../src/Screen/Encounter/Recording/EncounterSavedScreen';
import { QueueScreen } from '../../src/Screen/Encounter/Queue/QueueScreen';
import { HomeLayout } from '../../src/Screen/Encounter/Home/HomeLayout';
import { Localization } from '../../src/Localization';
import { ProsodyMeasureKind } from '../../src/Pipeline';
import { VoiceLevel } from '@/ViewModel/Encounter/Recording/Value/VoiceLevel';
import { VoiceLevelGeometry } from '@/ViewModel/Encounter/Recording/Value/VoiceLevelGeometry';
import { VoiceLevelFormatter } from '@/ViewModel/Encounter/Recording/VoiceLevelFormatter';
import { ProgressLine, ProgressLineKind } from '@/ViewModel/Encounter/Sheet/Value/ProgressLine';
import { EncounterSummaryAction, EncounterSummaryKind, SummaryContentView } from '@/ViewModel/Encounter/Sheet/Value/SummaryContentView';
import { EncounterTab } from '@/ViewModel/Encounter/Sheet/Value/EncounterTab';
import { type VoiceComparisonView } from '@/ViewModel/Encounter/Sheet/Voice/Value/VoiceComparisonView';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { ModelInstallStatus } from '@/ViewModel/Model/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/Model/Value/ModelInstallSummary';
import { QueueBannerView, QueueStatusKind } from '@/ViewModel/Queue/Value/QueueBannerView';
import { QueuedEncounterView } from '@/ViewModel/Queue/Value/QueuedEncounterView';
import { HeadingView } from '../../src/ViewModel/Encounter/Sheet/Value/HeadingView';
import { EncounterSheetView } from '../../src/ViewModel/Encounter/Sheet/Value/EncounterSheetView';
import { SummaryTabView } from '../../src/ViewModel/Encounter/Sheet/Value/SummaryTabView';
import { TranscriptTabView } from '../../src/ViewModel/Encounter/Sheet/Value/TranscriptTabView';
import { VoiceTabView } from '../../src/ViewModel/Encounter/Sheet/Value/VoiceTabView';
import { SettingsFormatter } from '../../src/ViewModel/Settings/SettingsFormatter';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof HomeLayout> = {
    title: 'Screen/Encounter',
    component: HomeLayout,
};

export default meta;
type Story = StoryObj<typeof HomeLayout>;

const localization = new Localization();
const homeFormatter = new HomeFormatter(localization, new SettingsFormatter(localization));
const voiceLevelFormatter = new VoiceLevelFormatter(localization);
const readySummary = new ModelInstallSummary(ModelInstallStatus.Ready, 4_400_000_000, 4_400_000_000);

const installProps = (summary: ModelInstallSummary) => ({
    installPanel: homeFormatter.getDownloadPanel(summary),
    recordHero: homeFormatter.getRecordHero(summary, null),
});

export const Home: Story = {
    render: () => (
        <HomeLayout
            dateLabel="Thursday 5 November"
            patientCard={null}
            onOpenIdentify={() => undefined}
            recent={StoryFixture.RECENT}
            runningPercent={38}
            runningTitle="Running · 38%"
            runningDetail={null}
            nbWaitingEncounters={2}
            isCharging
            {...installProps(readySummary)}
            onRecord={() => undefined}
            onOpenQueue={() => undefined}
            onOpenEncounter={() => undefined}
        />
    ),
};

export const HomeEmpty: Story = {
    render: () => (
        <HomeLayout
            dateLabel="Thursday 5 November"
            patientCard={null}
            onOpenIdentify={() => undefined}
            recent={[]}
            runningPercent={null}
            runningTitle={null}
            runningDetail={null}
            nbWaitingEncounters={0}
            isCharging={false}
            {...installProps(readySummary)}
            onRecord={() => undefined}
            onOpenQueue={() => undefined}
            onOpenEncounter={() => undefined}
        />
    ),
};

export const HomeInstalling: Story = {
    render: () => (
        <HomeLayout
            dateLabel="Thursday 5 November"
            patientCard={null}
            onOpenIdentify={() => undefined}
            recent={[]}
            runningPercent={null}
            runningTitle={null}
            runningDetail={null}
            nbWaitingEncounters={0}
            isCharging={false}
            {...installProps(new ModelInstallSummary(ModelInstallStatus.Installing, 673_000_000, 4_400_000_000))}
            onRecord={() => undefined}
            onOpenModels={() => undefined}
            onOpenQueue={() => undefined}
            onOpenEncounter={() => undefined}
        />
    ),
};

export const HomeNotInstalled: Story = {
    render: () => (
        <HomeLayout
            dateLabel="Thursday 5 November"
            patientCard={null}
            onOpenIdentify={() => undefined}
            recent={[]}
            runningPercent={null}
            runningTitle={null}
            runningDetail={null}
            nbWaitingEncounters={0}
            isCharging={false}
            {...installProps(new ModelInstallSummary(ModelInstallStatus.NotInstalled, 0, 4_400_000_000))}
            onRecord={() => undefined}
            onOpenModels={() => undefined}
            onInstall={() => undefined}
            onOpenQueue={() => undefined}
            onOpenEncounter={() => undefined}
        />
    ),
};

export const HomePaused: Story = {
    render: () => (
        <HomeLayout
            dateLabel="Thursday 5 November"
            patientCard={null}
            onOpenIdentify={() => undefined}
            recent={[]}
            runningPercent={null}
            runningTitle={null}
            runningDetail={null}
            nbWaitingEncounters={0}
            isCharging={false}
            {...installProps(new ModelInstallSummary(ModelInstallStatus.Paused, 673_000_000, 4_400_000_000))}
            onRecord={() => undefined}
            onOpenModels={() => undefined}
            onOpenQueue={() => undefined}
            onOpenEncounter={() => undefined}
        />
    ),
};

export const HomeFailed: Story = {
    render: () => (
        <HomeLayout
            dateLabel="Thursday 5 November"
            patientCard={null}
            onOpenIdentify={() => undefined}
            recent={[]}
            runningPercent={null}
            runningTitle={null}
            runningDetail={null}
            nbWaitingEncounters={0}
            isCharging={false}
            {...installProps(new ModelInstallSummary(ModelInstallStatus.Failed, 673_000_000, 4_400_000_000))}
            onRecord={() => undefined}
            onOpenModels={() => undefined}
            onRetry={() => undefined}
            onOpenQueue={() => undefined}
            onOpenEncounter={() => undefined}
        />
    ),
};

const recordingStage = (level: VoiceLevel, options: { isPaused?: boolean; ratio?: number } = {}) => (
    <RecordingLayout
        elapsed="42:17"
        startedAt="10:30"
        isPaused={options.isPaused ?? false}
        voiceLevel={voiceLevelFormatter.getView(level)}
        initialVoiceMotionRatio={options.ratio ?? 0}
        onStop={() => undefined}
    />
);

export const RecordingListening: Story = {
    render: () => recordingStage(VoiceLevel.Silence),
};

export const RecordingWeak: Story = {
    render: () => recordingStage(VoiceLevel.Weak, { ratio: VoiceLevelGeometry.getRatio(-44) }),
};

export const RecordingIdeal: Story = {
    render: () => recordingStage(VoiceLevel.Ideal, { ratio: VoiceLevelGeometry.getRatio(-26) }),
};

export const RecordingStrong: Story = {
    render: () => recordingStage(VoiceLevel.Strong, { ratio: VoiceLevelGeometry.getRatio(-6) }),
};

export const RecordingPaused: Story = {
    render: () => recordingStage(VoiceLevel.Paused, { isPaused: true }),
};

export const RecordingUnavailable: Story = {
    render: () => recordingStage(VoiceLevel.Unavailable),
};

export const Saved: Story = {
    render: () => <EncounterSavedScreen duration="48:17" timeRange="10:30 → 11:18" estimatedMinutes={8} />,
};

interface ScreenStoryProps {
    initialTab: EncounterTab;
    voice: VoiceComparisonView;
    summary?: SummaryContentView | null;
    initialVoiceKind?: ProsodyMeasureKind | null;
    progressLine?: ProgressLine | null;
    isVoiceReady?: boolean;
    isSummaryReady?: boolean;
    deviceTag?: string;
}

const SUMMARY = new SummaryContentView(
    EncounterSummaryKind.Ready,
    null,
    'Written by Tiro on this phone, from the transcript. It may contain errors.',
    ['The patient has slept badly for three weeks.', 'The workload has grown heavier and sleep followed.'],
);

const PREPARING_SUMMARY = new SummaryContentView(
    EncounterSummaryKind.Preparing,
    'Summary being prepared',
    'It will appear here in full. The transcript is already readable.',
);

const WAITING_SUMMARY = new SummaryContentView(
    EncounterSummaryKind.WaitingForCharge,
    'Summary at the next charge',
    'Tiro prepares it while the phone is charging.',
    [],
    'Prepare it now',
    EncounterSummaryAction.PrepareNow,
);

const ON_DEMAND_SUMMARY = new SummaryContentView(
    EncounterSummaryKind.OnDemand,
    'No summary yet',
    'Tiro can write it on this phone, from the transcript.',
    [],
    'Prepare the summary',
    EncounterSummaryAction.Prepare,
);

const FAILED_SUMMARY = new SummaryContentView(
    EncounterSummaryKind.Failed,
    'The summary did not complete',
    'The transcript is intact.',
    [],
    'Try again',
    EncounterSummaryAction.Retry,
);

const NOTHING_SUMMARY = new SummaryContentView(
    EncounterSummaryKind.NothingToSummarize,
    'No summary for this encounter',
    'No speech was detected.',
);

function ScreenStory({
    initialTab,
    voice,
    summary = null,
    initialVoiceKind = null,
    progressLine = null,
    isVoiceReady = true,
    isSummaryReady = true,
    deviceTag = 'transcribed on device · audio destroyed',
}: ScreenStoryProps): React.JSX.Element {
    const [tab, setTab] = useState(initialTab);
    const [voiceKind, setVoiceKind] = useState<ProsodyMeasureKind | null>(initialVoiceKind);

    const view = new EncounterSheetView(
        new HeadingView(
            EncounterSample.PATIENT_NAME,
            'patient-demo',
            'L',
            'Open the subject profile',
            EncounterSample.TITLE,
            `${EncounterSample.DURATION_MINUTES} min`,
            null,
            deviceTag,
            null,
        ),
        progressLine,
        null,
        false,
        new TranscriptTabView(EncounterSample.LINES, EncounterSample.TIMELINE, 'Timing cues: response delay.', null),
        new VoiceTabView(voice, null, false, null, isVoiceReady ? null : 'Analysis pending'),
        new SummaryTabView(summary ?? ON_DEMAND_SUMMARY, isSummaryReady ? null : 'Analysis pending'),
    );

    return (
        <EncounterScreen
            view={view}
            selectedTab={tab}
            selectedVoiceKind={voiceKind}
            onSelectTab={setTab}
            onSelectVoiceKind={setVoiceKind}
            onCloseVoiceChange={() => setVoiceKind(null)}
        />
    );
}

export const ScreenTranscript: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Transcript} voice={EncounterSample.VOICE} />,
};

export const ScreenVoice: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE} />,
};

export const ScreenVoiceDetail: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Voice}
            voice={EncounterSample.VOICE}
            initialVoiceKind={ProsodyMeasureKind.MedianPitch}
        />
    ),
};

export const ScreenVoiceStable: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_STABLE} />,
};

export const ScreenVoiceBeforeHabit: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_BUILDING} />,
};

export const ScreenVoiceNotComparable: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_NOT_COMPARABLE} />,
};

export const ScreenVoiceUnavailable: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_UNAVAILABLE} />,
};

export const ScreenVoiceProcessing: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_PROCESSING} />,
};

export const ScreenProgressConfirmVoice: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Transcript}
            voice={EncounterSample.VOICE}
            progressLine={
                new ProgressLine(ProgressLineKind.ConfirmVoice, 'Whose voice is this?')
            }
            isVoiceReady={false}
        />
    ),
};

export const ScreenProgressRunning: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Transcript}
            voice={EncounterSample.VOICE_PROCESSING}
            progressLine={
                new ProgressLine(
                    ProgressLineKind.Running,
                    'Analysis in progress',
                    'voice and summary remain',
                )
            }
            isVoiceReady={false}
            deviceTag="transcribed on device"
        />
    ),
};

export const ScreenProgressSummaryOnly: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Transcript}
            voice={EncounterSample.VOICE}
            progressLine={
                new ProgressLine(
                    ProgressLineKind.Running,
                    'Analysis in progress',
                    'summary remains',
                )
            }
        />
    ),
};

export const ScreenProgressWaitingForCharge: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Transcript}
            voice={EncounterSample.VOICE}
            progressLine={
                new ProgressLine(
                    ProgressLineKind.WaitingForCharge,
                    'Resumes on charge',
                    'summary remains',
                )
            }
        />
    ),
};

export const ScreenProgressPaused: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Transcript}
            voice={EncounterSample.VOICE}
            progressLine={
                new ProgressLine(
                    ProgressLineKind.Paused,
                    'Analysis paused',
                    'resumes automatically',
                )
            }
        />
    ),
};

export const ScreenSummary: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Summary} voice={EncounterSample.VOICE} summary={SUMMARY} />,
};

export const ScreenSummaryPreparing: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Summary}
            voice={EncounterSample.VOICE}
            summary={PREPARING_SUMMARY}
            isSummaryReady={false}
        />
    ),
};

export const ScreenSummaryWaitingForCharge: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Summary}
            voice={EncounterSample.VOICE}
            summary={WAITING_SUMMARY}
            isSummaryReady={false}
        />
    ),
};

export const ScreenSummaryOnDemand: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Summary}
            voice={EncounterSample.VOICE}
            summary={ON_DEMAND_SUMMARY}
            isSummaryReady={false}
        />
    ),
};

export const ScreenSummaryFailed: Story = {
    render: () => (
        <ScreenStory
            initialTab={EncounterTab.Summary}
            voice={EncounterSample.VOICE}
            summary={FAILED_SUMMARY}
            isSummaryReady={false}
        />
    ),
};

export const ScreenSummaryNothing: Story = {
    render: () => (
        <ScreenStory initialTab={EncounterTab.Summary} voice={EncounterSample.VOICE} summary={NOTHING_SUMMARY} />
    ),
};

export const QueueWaitingForCharge: Story = {
    render: () => (
        <QueueScreen
            status={
                new QueueBannerView(
                    QueueStatusKind.WaitingForCharge,
                    'Waiting for the charger',
                    'Plug the phone in to run the transcription.',
                )
            }
            nbQueuedEncounters={2}
            overallProgress={0.3}
            next={[
                new QueuedEncounterView('1', 'Yesterday 16:00', '55 min · pending'),
                new QueuedEncounterView('2', 'Tue. 14:00', '41 min · pending', 63),
            ]}
        />
    ),
};
