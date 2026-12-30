import type { Meta, StoryObj } from '@storybook/react-native';
import { AnalysisStage } from '@/ViewModel/Queue/Value/AnalysisStage';
import { AnalysisStageStatus } from '@/ViewModel/Queue/Value/AnalysisStageStatus';
import { AnalysisStatus, AnalysisStatusKind } from '@/ViewModel/Queue/Value/AnalysisStatus';
import { AnalysisScreen } from '../../src/Screen/Encounter/Detail/AnalysisScreen';
import { EncounterAnalysisConfirmation } from '../../src/ViewModel/Encounter/Analysis/Value/EncounterAnalysisConfirmation';

const meta: Meta<typeof AnalysisScreen> = {
    title: 'Screen/Analysis',
    component: AnalysisScreen,
};

export default meta;
type Story = StoryObj<typeof AnalysisScreen>;

const RUNNING_STAGES = [
    new AnalysisStage('Voice', '', AnalysisStageStatus.Done),
    new AnalysisStage('Text', '', AnalysisStageStatus.Running),
    new AnalysisStage('Speakers', '', AnalysisStageStatus.Todo),
    new AnalysisStage('Audio destroyed', '', AnalysisStageStatus.Todo),
    new AnalysisStage('Subject recognised', '', AnalysisStageStatus.Todo),
    new AnalysisStage('Mini-summary', 'On demand, from the encounter', AnalysisStageStatus.Todo),
];

const DONE_STAGES = [
    new AnalysisStage('Voice', '', AnalysisStageStatus.Done),
    new AnalysisStage('Text', '', AnalysisStageStatus.Done),
    new AnalysisStage('Speakers', 'You and another voice', AnalysisStageStatus.Done),
    new AnalysisStage('Audio destroyed', 'No sound trace of the encounter remains', AnalysisStageStatus.Done),
    new AnalysisStage('Subject recognised', 'Subject Lotus', AnalysisStageStatus.Done),
    new AnalysisStage('Mini-summary', 'On demand, from the encounter', AnalysisStageStatus.Todo),
];

export const Running: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={RUNNING_STAGES}
            status={new AnalysisStatus(AnalysisStatusKind.Active, 'On battery · analysis in progress')}
        />
    ),
};

export const WaitingForCharge: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={RUNNING_STAGES}
            status={
                new AnalysisStatus(
                    AnalysisStatusKind.Waiting,
                    'Waiting for charge',
                    'Starts when the phone is plugged in',
                )
            }
        />
    ),
};

export const CoolingDown: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={RUNNING_STAGES}
            status={
                new AnalysisStatus(
                    AnalysisStatusKind.Waiting,
                    'Cooling down',
                    'Paused for a moment to keep the phone temperate',
                )
            }
        />
    ),
};

export const Retrying: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={RUNNING_STAGES}
            status={
                new AnalysisStatus(
                    AnalysisStatusKind.Waiting,
                    'Retrying',
                    'The previous pass did not complete; a new attempt is queued',
                )
            }
        />
    ),
};

export const Queued: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={RUNNING_STAGES}
            status={
                new AnalysisStatus(
                    AnalysisStatusKind.Waiting,
                    'In the queue',
                    'Starts after the encounter in progress',
                )
            }
        />
    ),
};

export const Completed: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={DONE_STAGES}
            status={new AnalysisStatus(AnalysisStatusKind.Active, 'On battery · analysis in progress')}
        />
    ),
};

export const NoStatus: Story = {
    render: () => <AnalysisScreen encounterLabel="Tuesday · 28 min" stages={DONE_STAGES} status={null} />,
};

const AWAITING_STAGES = [
    new AnalysisStage('Voice', '', AnalysisStageStatus.Done),
    new AnalysisStage('Text', '', AnalysisStageStatus.Done),
    new AnalysisStage('Speakers', 'You and another voice', AnalysisStageStatus.Done),
    new AnalysisStage('Audio destroyed', 'No sound trace of the encounter remains', AnalysisStageStatus.Done),
    new AnalysisStage('Subject recognised', 'Your confirmation is needed', AnalysisStageStatus.Ask),
    new AnalysisStage('Mini-summary', 'On demand, from the encounter', AnalysisStageStatus.Todo),
];

export const AwaitingConfirmationWithClosest: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={AWAITING_STAGES}
            subjectConfirmation={new EncounterAnalysisConfirmation('Subject Saule')}
        />
    ),
};

export const AwaitingConfirmationWithoutClosest: Story = {
    render: () => (
        <AnalysisScreen
            encounterLabel="Tuesday · 28 min"
            stages={AWAITING_STAGES}
            subjectConfirmation={new EncounterAnalysisConfirmation(null)}
        />
    ),
};
