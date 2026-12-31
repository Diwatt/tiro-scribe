import type { Meta, StoryObj } from '@storybook/react-native';
import { LaunchScreen } from '../../src/Screen/Start/LaunchScreen';
import { RecoveryKitStepLayout } from '../../src/Screen/Onboarding/RecoveryKitStepLayout';
import { VaultStepLayout } from '../../src/Screen/Onboarding/VaultStepLayout';
import { VoiceStepLayout } from '../../src/Screen/Onboarding/VoiceStepLayout';
import { WelcomeScreen } from '../../src/Screen/Start/WelcomeScreen';
import { LanguageOption } from '@/ViewModel/Onboarding/Value/LanguageOption';
import { CalibrationStatus } from '../../src/ViewModel/Onboarding/Value/CalibrationStatus';

const meta: Meta<typeof LaunchScreen> = {
    title: 'Screen/Start',
    component: LaunchScreen,
};

export default meta;
type Story = StoryObj<typeof LaunchScreen>;

export const Launch: Story = { render: () => <LaunchScreen /> };

export const Welcome: Story = { render: () => <WelcomeScreen /> };

export const VaultStep: Story = {
    render: () => (
        <VaultStepLayout
            step={1}
            total={2}
            languages={[new LanguageOption('fr', 'French'), new LanguageOption('en', 'English')]}
            selectedLanguage="fr"
            email="practice@example.org"
            password="example-passphrase"
            confirmation="example-passphrase"
            strength={0.75}
            strengthLabel="Medium · add a word to make it strong"
        />
    ),
};

export const RecoveryKitStep: Story = {
    render: () => <RecoveryKitStepLayout step={3} total={3} codeGroups={['XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX']} isStored={false} />,
};

export const VoiceStep: Story = {
    render: () => <VoiceStepLayout step={2} total={2} status={CalibrationStatus.Ready} isMicrophoneOnBluetooth={false} />,
};

export const VoiceStepBluetooth: Story = {
    render: () => <VoiceStepLayout step={2} total={2} status={CalibrationStatus.Ready} isMicrophoneOnBluetooth />,
};

export const VoiceStepRecording: Story = {
    render: () => (
        <VoiceStepLayout step={2} total={2} status={CalibrationStatus.RecordingClose} isMicrophoneOnBluetooth={false} />
    ),
};

export const VoiceStepPermission: Story = {
    render: () => (
        <VoiceStepLayout step={2} total={2} status={CalibrationStatus.NeedsPermission} isMicrophoneOnBluetooth={false} />
    ),
};
