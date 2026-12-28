import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { useState } from 'react';
import { EncounterScreen } from '../../src/Screen/Encounter/Detail/EncounterScreen';
import { EncounterSample } from '../../src/Screen/Encounter/Detail/EncounterSample';
import { RecordingStage } from '../../src/Screen/Encounter/Recording/RecordingStage';
import { EncounterSavedScreen } from '../../src/Screen/Encounter/Recording/EncounterSavedScreen';
import { QueueScreen } from '../../src/Screen/Encounter/Queue/QueueScreen';
import { EncountersHomeScreen } from '../../src/Screen/Encounter/Home/EncountersHomeScreen';
import { Localization } from '../../src/Localization';
import { ProsodyMeasureKind } from '../../src/Pipeline';
import {
    EncounterTab,
    EncounterSummaryFormatter,
    HomeFormatter,
    ModelInstallStatus,
    ModelInstallSummary,
    QueuedEncounter,
    QueueStatus,
    QueueStatusKind,
    VoiceLevel,
    VoiceLevelFormatter,
    VoiceLevelGeometry,
    type VoiceReading,
} from '../../src/ViewData';
import { SettingsFormatter } from '../../src/ViewData/Settings/SettingsFormatter';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof EncountersHomeScreen> = {
    title: 'Screen/Encounter',
    component: EncountersHomeScreen,
};

export default meta;
type Story = StoryObj<typeof EncountersHomeScreen>;

const localization = new Localization();
const homeFormatter = new HomeFormatter(localization, new SettingsFormatter(localization));
const voiceLevelFormatter = new VoiceLevelFormatter(localization);
const readySummary = new ModelInstallSummary(ModelInstallStatus.Ready, 4_400_000_000, 4_400_000_000);

const installProps = (summary: ModelInstallSummary) => ({
    installPanel: homeFormatter.getDownloadPanelOf(summary),
    recordHero: homeFormatter.getRecordHeroOf(summary, null),
});

export const Home: Story = {
    render: () => (
        <EncountersHomeScreen
            dateLabel="Thursday 5 November"
            subjectPrompt={null}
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
        <EncountersHomeScreen
            dateLabel="Thursday 5 November"
            subjectPrompt={null}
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
        <EncountersHomeScreen
            dateLabel="Thursday 5 November"
            subjectPrompt={null}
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
        <EncountersHomeScreen
            dateLabel="Thursday 5 November"
            subjectPrompt={null}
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
        <EncountersHomeScreen
            dateLabel="Thursday 5 November"
            subjectPrompt={null}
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
        <EncountersHomeScreen
            dateLabel="Thursday 5 November"
            subjectPrompt={null}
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
    <RecordingStage
        elapsed="42:17"
        startedAt="10:30"
        isPaused={options.isPaused ?? false}
        voiceLevel={voiceLevelFormatter.getReadingOf(level)}
        initialVoiceMotionRatio={options.ratio ?? 0}
        onStop={() => undefined}
    />
);

export const RecordingListening: Story = {
    render: () => recordingStage(VoiceLevel.Silence),
};

export const RecordingWeak: Story = {
    render: () => recordingStage(VoiceLevel.Weak, { ratio: VoiceLevelGeometry.getRatioOf(-44) }),
};

export const RecordingIdeal: Story = {
    render: () => recordingStage(VoiceLevel.Ideal, { ratio: VoiceLevelGeometry.getRatioOf(-26) }),
};

export const RecordingStrong: Story = {
    render: () => recordingStage(VoiceLevel.Strong, { ratio: VoiceLevelGeometry.getRatioOf(-6) }),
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
    voice: VoiceReading;
    summary?: EncounterSummaryFormatter | null;
    initialVoiceKind?: ProsodyMeasureKind | null;
}

const SUMMARY = new EncounterSummaryFormatter(
    ['The patient has slept badly for three weeks.', 'The workload has grown heavier and sleep followed.'],
    true,
    2,
);

const IN_PROGRESS_SUMMARY = new EncounterSummaryFormatter(['The patient has slept badly.'], false, 1);

function ScreenStory({ initialTab, voice, summary = null, initialVoiceKind = null }: ScreenStoryProps): React.JSX.Element {
    const [tab, setTab] = useState(initialTab);
    const [voiceKind, setVoiceKind] = useState<ProsodyMeasureKind | null>(initialVoiceKind);

    return (
        <EncounterScreen
            patientName={EncounterSample.PATIENT_NAME}
            patientKey="patient-demo"
            title={EncounterSample.TITLE}
            duration={`${EncounterSample.DURATION_MINUTES} min`}
            rank={null}
            lines={EncounterSample.LINES}
            timeline={EncounterSample.TIMELINE}
            timingNote="Timing cues: response delay."
            voice={voice}
            selectedVoiceKind={voiceKind}
            onSelectVoiceChange={setVoiceKind}
            onCloseVoiceChange={() => setVoiceKind(null)}
            summary={summary}
            selectedTab={tab}
            onSelectTab={setTab}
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

export const ScreenSummary: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Summary} voice={EncounterSample.VOICE} summary={SUMMARY} />,
};

export const ScreenSummaryInProgress: Story = {
    render: () => (
        <ScreenStory initialTab={EncounterTab.Summary} voice={EncounterSample.VOICE} summary={IN_PROGRESS_SUMMARY} />
    ),
};

export const QueueWaitingForCharge: Story = {
    render: () => (
        <QueueScreen
            status={
                new QueueStatus(
                    QueueStatusKind.WaitingForCharge,
                    'Waiting for the charger',
                    'Plug the phone in to run the transcription.',
                )
            }
            nbQueuedEncounters={2}
            overallProgress={0.3}
            next={[
                new QueuedEncounter('1', 'Yesterday 16:00', '55 min · pending'),
                new QueuedEncounter('2', 'Tue. 14:00', '41 min · pending', 63),
            ]}
        />
    ),
};
