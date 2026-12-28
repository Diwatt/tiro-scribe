import type { Meta, StoryObj } from '@storybook/react-native';
import { EncountersHomeScreen } from '../../src/Screen/Encounter/Home/EncountersHomeScreen';
import { VoiceIdentificationScreen } from '../../src/Screen/Encounter/Identify/VoiceIdentificationScreen';
import { VaultRecoveryScreen } from '../../src/Screen/Start/VaultRecoveryScreen';
import { Localization } from '../../src/Localization';
import {
    HomeFormatter,
    ModelInstallStatus,
    ModelInstallSummary,
    PatientStatus,
    PatientSummary,
} from '../../src/ViewData';
import { SettingsFormatter } from '../../src/ViewData/Settings/SettingsFormatter';
import { HomeSubjectPrompt } from '../../src/State/Home/Value/HomeSubjectPrompt';
import { HomeSubjectPromptKind } from '../../src/State/Home/Value/HomeSubjectPromptKind';
import { VaultRecoveryCause } from '../../src/State/Start/VaultRecoveryCause';
import { StoryFixture } from '../Fixture/StoryFixture';

const meta: Meta<typeof VoiceIdentificationScreen> = {
    title: 'Screen/VoiceIdentification',
    component: VoiceIdentificationScreen,
};

export default meta;
type Story = StoryObj<typeof VoiceIdentificationScreen>;

const PROPOSALS = ['the open door', 'the long winter', 'the quiet shore'];

const CONFIRMED_SUBJECTS = [
    new PatientSummary('a', 'the wolf man', '6 days ago', '12 encounters', PatientStatus.None, ''),
    new PatientSummary('b', 'Subject Cedar', '9 days ago', '1 encounter', PatientStatus.None, ''),
    new PatientSummary('c', 'Subject Amber', '3 weeks ago', '7 encounters', PatientStatus.None, ''),
];

const localization = new Localization();
const homeFormatter = new HomeFormatter(localization, new SettingsFormatter(localization));
const readySummary = new ModelInstallSummary(ModelInstallStatus.Ready, 0, 0);

const homeProps = {
    dateLabel: 'Thursday 5 November',
    recent: StoryFixture.RECENT,
    runningPercent: null,
    runningTitle: null,
    runningDetail: null,
    nbWaitingEncounters: 0,
    isCharging: false,
    installPanel: null,
    recordHero: homeFormatter.getRecordHeroOf(readySummary, null),
    onRecord: () => undefined,
    onInstall: () => undefined,
    onRetry: () => undefined,
    onOpenModels: () => undefined,
    onOpenQueue: () => undefined,
    onOpenEncounter: () => undefined,
    onOpenIdentify: () => undefined,
};

export const HomeIdentify: Story = {
    render: () => (
        <EncountersHomeScreen
            {...homeProps}
            subjectPrompt={
                new HomeSubjectPrompt(
                    HomeSubjectPromptKind.NewVoice,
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
        <EncountersHomeScreen
            {...homeProps}
            subjectPrompt={
                new HomeSubjectPrompt(
                    HomeSubjectPromptKind.FirstName,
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
