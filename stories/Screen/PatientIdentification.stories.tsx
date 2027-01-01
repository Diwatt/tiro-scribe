import type { Meta, StoryObj } from '@storybook/react-native';
import { HomeLayout } from '../../src/Screen/Encounter/Home/HomeLayout';
import { PatientIdentificationScreen } from '../../src/Screen/PatientIdentification/PatientIdentificationScreen';
import { BrokenVaultScreen } from '../../src/Screen/Start/BrokenVaultScreen';
import { BrokenVaultCause } from '../../src/ViewModel/Start/Recovery/Value/BrokenVaultCause';
import { Localization } from '../../src/Localization';
import { HomeFormatter } from '@/ViewModel/Home/HomeFormatter';
import { QueuePanelView } from '@/ViewModel/Home/Value/QueuePanelView';
import { ModelInstallStatus } from '@/ViewModel/ModelCatalog/Value/ModelInstallStatus';
import { ModelInstallSummary } from '@/ViewModel/ModelCatalog/Value/ModelInstallSummary';
import { PatientStatus } from '@/ViewModel/Patient/Value/PatientStatus';
import { PatientPreviewView } from '@/ViewModel/Patient/Value/PatientPreviewView';
import { SettingsFormatter } from '../../src/ViewModel/Settings/SettingsFormatter';
import { HomePatientCard } from '../../src/ViewModel/Home/Value/HomePatientCard';
import { HomePatientCardKind } from '../../src/ViewModel/Home/Value/HomePatientCardKind';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof PatientIdentificationScreen> = {
    title: 'Screen/PatientIdentification',
    component: PatientIdentificationScreen,
};

export default meta;
type Story = StoryObj<typeof PatientIdentificationScreen>;

const PROPOSALS = ['the open door', 'the long winter', 'the quiet shore'];

const CONFIRMED_SUBJECTS = [
    new PatientPreviewView('a', 'the wolf man', 'M', '6 days ago', '12 encounters', PatientStatus.None, ''),
    new PatientPreviewView('b', 'Subject Cedar', 'C', '9 days ago', '1 encounter', PatientStatus.None, ''),
    new PatientPreviewView('c', 'Subject Amber', 'A', '3 weeks ago', '7 encounters', PatientStatus.None, ''),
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
    onChooseOtherPatient: () => undefined,
    onSelectPatient: () => undefined,
    onClosePatientSelector: () => undefined,
    onPatientQueryChange: () => undefined,
    onOpenNameZone: () => undefined,
    onSelectProposal: () => undefined,
    onFreeNameChange: () => undefined,
    onRegenerateNames: () => undefined,
    onUseName: () => undefined,
    onKeepPseudonym: () => undefined,
};

export const IdentifyVoice: Story = { render: () => <PatientIdentificationScreen {...identificationProps} /> };

export const IdentifyVoiceWithSelector: Story = {
    render: () => (
        <PatientIdentificationScreen
            {...identificationProps}
            isSelectorOpen
            query=""
            patients={CONFIRMED_SUBJECTS}
        />
    ),
};

export const IdentifyName: Story = {
    render: () => (
        <PatientIdentificationScreen
            {...identificationProps}
            isNameZoneOpen
            proposals={PROPOSALS}
            selectedProposal="the long winter"
            chosenName="the long winter"
        />
    ),
};

export const IdentifyNoCandidate: Story = {
    render: () => <PatientIdentificationScreen {...identificationProps} closestPatientName={null} />,
};

export const IdentifyGenerating: Story = {
    render: () => <PatientIdentificationScreen {...identificationProps} isNameZoneOpen isGenerating />,
};

export const IdentifyNoProposal: Story = {
    render: () => <PatientIdentificationScreen {...identificationProps} isNameZoneOpen proposals={[]} />,
};

export const IdentifyAssociationError: Story = {
    render: () => (
        <PatientIdentificationScreen {...identificationProps} error="The association failed. Try again." />
    ),
};

export const IdentifyFirstName: Story = {
    render: () => (
        <PatientIdentificationScreen
            {...identificationProps}
            isProvisional={false}
            closestPatientName={null}
            pseudonym="Subject 1"
            proposals={PROPOSALS}
        />
    ),
};

export const VaultRecoveryInterrupted: Story = {
    render: () => <BrokenVaultScreen cause={BrokenVaultCause.InterruptedSetup} />,
};

export const VaultRecoveryInterruptedConfirm: Story = {
    render: () => <BrokenVaultScreen cause={BrokenVaultCause.InterruptedSetup} isAwaitingConfirmation />,
};

export const VaultRecoveryWontOpen: Story = {
    render: () => <BrokenVaultScreen cause={BrokenVaultCause.WontOpen} />,
};

export const VaultRecoveryWontOpenConfirm: Story = {
    render: () => <BrokenVaultScreen cause={BrokenVaultCause.WontOpen} isAwaitingConfirmation />,
};
