import type { Meta, StoryObj } from '@storybook/react-native';
import { HomeLayout } from '../../src/Screen/Encounter/Home/HomeLayout';
import { VoiceIdentificationScreen } from '../../src/Screen/Encounter/Identify/VoiceIdentificationScreen';
import { VaultRecoveryScreen } from '../../src/Screen/Start/VaultRecoveryScreen';
import { VaultRecoveryCause } from '../../src/ViewModel/Start/Recovery/Value/VaultRecoveryCause';
import { Localization } from '../../src/Localization';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { QueuePanelView } from '@/ViewModel/Home/Value/QueuePanelView';
import { ModelInstallStatus } from '@/ViewModel/Model/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/Model/Value/ModelInstallSummary';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientRowView } from '@/ViewModel/Patient/Value/PatientRowView';
import { SettingsFormatter } from '../../src/ViewModel/Settings/SettingsFormatter';
import { HomePatientCard } from '../../src/ViewModel/Home/Value/HomePatientCard';
import { HomePatientCardKind } from '../../src/ViewModel/Home/Value/HomePatientCardKind';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof VoiceIdentificationScreen> = {
    title: 'Screen/VoiceIdentification',
    component: VoiceIdentificationScreen,
};

export default meta;
type Story = StoryObj<typeof VoiceIdentificationScreen>;

const PROPOSALS = ['the open door', 'the long winter', 'the quiet shore'];

const CONFIRMED_SUBJECTS = [
    new PatientRowView('a', 'the wolf man', 'M', '6 days ago', '12 encounters', PatientStatus.None, ''),
    new PatientRowView('b', 'Subject Cedar', 'C', '9 days ago', '1 encounter', PatientStatus.None, ''),
    new PatientRowView('c', 'Subject Amber', 'A', '3 weeks ago', '7 encounters', PatientStatus.None, ''),
];

const localization = new Localization();
const homeFormatter = new HomeFormatter(localization, new SettingsFormatter(localization));
const readySummary = new ModelInstallSummary(ModelInstallStatus.Ready, 0, 0);

const homeProps = {
    dateLabel: 'Thursday 5 November',
    recent: StoryFixture.RECENT,
    queue: new QueuePanelView(0, false, null, null, null),
    installPanel: null,
    recordHero: homeFormatter.getRecordHero(readySummary, null),
    onRecord: () => undefined,
    onInstall: () => undefined,
    onRetry: () => undefined,
    onOpenModels: () => undefined,
    onOpenRunning: () => undefined,
    onOpenQueue: () => undefined,
    onOpenEncounter: () => undefined,
    onOpenIdentify: () => undefined,
};

export const HomeIdentify: Story = {
    render: () => (
        <HomeLayout
            {...homeProps}
            patientCard={
                new HomePatientCard(
                    HomePatientCardKind.NewVoice,
                    'enc-prov',
                    '4 Nov · 10:30',
                    'Sleep more regular since returning to work half time.',
                    'the wolf man',
                )
            }
        />
    ),
};

export const HomeName: Story = {
    render: () => (
        <HomeLayout
            {...homeProps}
            patientCard={
                new HomePatientCard(
                    HomePatientCardKind.FirstName,
                    'enc-first',
                    '4 Nov · 10:30',
                    'Sleep more regular since returning to work half time.',
                )
            }
        />
    ),
};

const identificationProps = {
    encounterTitle: 'Wednesday 4 November · 10:30',
    durationLabel: '48 min',
    summaryParagraphs: [
        'Sleep more regular since returning to work half time.',
        'Still tense with his sister, met on Sunday.',
    ],
    closestPatientName: 'the wolf man',
    pseudonym: 'Subject 2',
    isProvisional: true,
    onBack: () => undefined,
    onAssignToClosest: () => undefined,
    onChooseOtherSubject: () => undefined,
    onSelectSubject: () => undefined,
    onCloseSubjectSelector: () => undefined,
    onSubjectQueryChange: () => undefined,
    onOpenNameZone: () => undefined,
    onSelectProposal: () => undefined,
    onFreeNameChange: () => undefined,
    onRegenerateNames: () => undefined,
    onUseName: () => undefined,
    onKeepPseudonym: () => undefined,
};

export const IdentifyVoice: Story = { render: () => <VoiceIdentificationScreen {...identificationProps} /> };

export const IdentifyVoiceWithSelector: Story = {
    render: () => (
        <VoiceIdentificationScreen
            {...identificationProps}
            isSelectorOpen
            query=""
            patients={CONFIRMED_SUBJECTS}
        />
    ),
};

export const IdentifyName: Story = {
    render: () => (
        <VoiceIdentificationScreen
            {...identificationProps}
            isNameZoneOpen
            proposals={PROPOSALS}
            selectedProposal="the long winter"
            chosenName="the long winter"
        />
    ),
};

export const IdentifyNoCandidate: Story = {
    render: () => <VoiceIdentificationScreen {...identificationProps} closestPatientName={null} />,
};

export const IdentifyGenerating: Story = {
    render: () => <VoiceIdentificationScreen {...identificationProps} isNameZoneOpen isGenerating />,
};

export const IdentifyNoProposal: Story = {
    render: () => <VoiceIdentificationScreen {...identificationProps} isNameZoneOpen proposals={[]} />,
};

export const IdentifyAssociationError: Story = {
    render: () => (
        <VoiceIdentificationScreen {...identificationProps} error="The association failed. Try again." />
    ),
};

export const IdentifyFirstName: Story = {
    render: () => (
        <VoiceIdentificationScreen
            {...identificationProps}
            isProvisional={false}
            closestPatientName={null}
            pseudonym="Subject 1"
            proposals={PROPOSALS}
        />
    ),
};

export const VaultRecoveryInterrupted: Story = {
    render: () => <VaultRecoveryScreen cause={VaultRecoveryCause.InterruptedSetup} />,
};

export const VaultRecoveryInterruptedConfirm: Story = {
    render: () => <VaultRecoveryScreen cause={VaultRecoveryCause.InterruptedSetup} isAwaitingConfirmation />,
};

export const VaultRecoveryWontOpen: Story = {
    render: () => <VaultRecoveryScreen cause={VaultRecoveryCause.WontOpen} />,
};

export const VaultRecoveryWontOpenConfirm: Story = {
    render: () => <VaultRecoveryScreen cause={VaultRecoveryCause.WontOpen} isAwaitingConfirmation />,
};
