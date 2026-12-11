import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { useState } from 'react';
import { EncounterScreen } from '../../src/Screen/Encounter/EncounterScreen';
import { EncounterSample } from '../../src/Screen/Encounter/EncounterSample';
import { RecordingStage } from '../../src/Screen/Encounter/RecordingStage';
import { EncounterSavedScreen } from '../../src/Screen/Encounter/EncounterSavedScreen';
import { EncountersHomeScreen } from '../../src/Screen/Encounter/EncountersHomeScreen';
import { EncounterTab, EncounterSummaryDisplay, type EncounterVoice, SummaryFactLine } from '../../src/Screen/Display';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof EncountersHomeScreen> = {
    title: 'Screen/Encounter',
    component: EncountersHomeScreen,
};

export default meta;
type Story = StoryObj<typeof EncountersHomeScreen>;

export const Home: Story = {
    render: () => (
        <EncountersHomeScreen dateLabel="Thursday 5 November" recent={StoryFixture.RECENT} runningPercent={38} nbWaitingEncounters={2} />
    ),
};

export const HomeEmpty: Story = {
    render: () => <EncountersHomeScreen dateLabel="Thursday 5 November" recent={[]} />,
};

export const HomeFirstRun: Story = {
    render: () => <EncountersHomeScreen dateLabel="Thursday 5 November" recent={[]} isSetupNeeded />,
};

export const Recording: Story = {
    render: () => <RecordingStage elapsed="42:17" startedAt="10:30" isPaused={false} onStop={() => undefined} />,
};

export const Saved: Story = {
    render: () => <EncounterSavedScreen duration="48:17" timeRange="10:30 → 11:18" estimatedMinutes={8} />,
};

interface ScreenStoryProps {
    initialTab: EncounterTab;
    voice: EncounterVoice;
    summary?: EncounterSummaryDisplay | null;
}

const SUMMARY = new EncounterSummaryDisplay(
    ['Sleep', 'Work anxiety'],
    [
        new SummaryFactLine('turn-1', 'The patient has slept badly for three weeks.', '02:14', 'Patient'),
        new SummaryFactLine('turn-2', 'The workload has grown heavier.', '05:40', 'Patient'),
    ],
    true,
    2,
);

const IN_PROGRESS_SUMMARY = new EncounterSummaryDisplay(['Sleep'], [], false, 1);

function ScreenStory({ initialTab, voice, summary = null }: ScreenStoryProps): React.JSX.Element {
    const [tab, setTab] = useState(initialTab);

    return (
        <EncounterScreen
            patientName={EncounterSample.PATIENT_NAME}
            title={EncounterSample.TITLE}
            duration={`${EncounterSample.DURATION_MINUTES} min`}
            rank={null}
            lines={EncounterSample.LINES}
            timeline={EncounterSample.TIMELINE}
            voice={voice}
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

export const ScreenVoiceBeforeHabit: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_EARLY} />,
};

export const ScreenSummary: Story = {
    render: () => <ScreenStory initialTab={EncounterTab.Summary} voice={EncounterSample.VOICE} summary={SUMMARY} />,
};

export const ScreenSummaryInProgress: Story = {
    render: () => (
        <ScreenStory initialTab={EncounterTab.Summary} voice={EncounterSample.VOICE} summary={IN_PROGRESS_SUMMARY} />
    ),
};
