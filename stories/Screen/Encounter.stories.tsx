import type { Meta, StoryObj } from '@storybook/react-native';
import type React from 'react';
import { useState } from 'react';
import { EncounterDetailScreen } from '../../src/Screen/Encounter/EncounterDetailScreen';
import { EncounterSample } from '../../src/Screen/Encounter/EncounterSample';
import { RecordingStage } from '../../src/Screen/Encounter/RecordingStage';
import { EncounterSavedScreen } from '../../src/Screen/Encounter/EncounterSavedScreen';
import { EncountersHomeScreen } from '../../src/Screen/Encounter/EncountersHomeScreen';
import { EncounterTab, type EncounterVoice } from '../../src/Screen/Display';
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

interface DetailProps {
    initialTab: EncounterTab;
    voice: EncounterVoice;
}

function Detail({ initialTab, voice }: DetailProps): React.JSX.Element {
    const [tab, setTab] = useState(initialTab);

    return (
        <EncounterDetailScreen
            patientName={EncounterSample.PATIENT_NAME}
            rank={EncounterSample.RANK}
            title={EncounterSample.TITLE}
            duration={`${EncounterSample.DURATION_MINUTES} min`}
            lines={EncounterSample.LINES}
            voice={voice}
            selectedTab={tab}
            onSelectTab={setTab}
        />
    );
}

export const DetailTranscript: Story = {
    render: () => <Detail initialTab={EncounterTab.Transcript} voice={EncounterSample.VOICE} />,
};

export const DetailVoice: Story = {
    render: () => <Detail initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE} />,
};

export const DetailVoiceBeforeHabit: Story = {
    render: () => <Detail initialTab={EncounterTab.Voice} voice={EncounterSample.VOICE_EARLY} />,
};
