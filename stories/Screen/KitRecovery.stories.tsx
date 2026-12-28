import type { Meta, StoryObj } from '@storybook/react-native';
import { KitCodeScreen } from '../../src/Screen/Start/KitCodeScreen';
import { KitMissingScreen } from '../../src/Screen/Start/KitMissingScreen';
import { KitNewPasswordScreen } from '../../src/Screen/Start/KitNewPasswordScreen';
import { KitCodeResult } from '../../src/State/Start/KitCodeResult';
import { KitPasswordResult } from '../../src/State/Start/KitPasswordResult';

const meta: Meta<typeof KitCodeScreen> = {
    title: 'Screen/KitRecovery',
    component: KitCodeScreen,
};

export default meta;
type Story = StoryObj<typeof KitCodeScreen>;

const NOOP = (): void => undefined;

const codeProps = {
    result: KitCodeResult.Idle,
    onCodeChange: NOOP,
    onContinue: NOOP,
    onOpenMissing: NOOP,
};

const newPasswordProps = {
    password: 'Correct-Horse-Battery-Staple-42!',
    confirmation: 'Correct-Horse-Battery-Staple-42!',
    strength: 1,
    strengthLabel: 'Strong',
    result: KitPasswordResult.Idle,
    onPasswordChange: NOOP,
    onConfirmationChange: NOOP,
    onSubmit: NOOP,
};

export const KitCode: Story = {
    render: () => <KitCodeScreen {...codeProps} code="ABCD-EFGH-JKLM" />,
};

export const KitCodePartial: Story = {
    render: () => <KitCodeScreen {...codeProps} code="ABCD-EF" />,
};

export const KitNewPassword: Story = {
    render: () => <KitNewPasswordScreen {...newPasswordProps} />,
};

export const KitMissing: Story = {
    render: () => <KitMissingScreen onEnterCode={NOOP} onRetryPassword={NOOP} onResetVault={NOOP} />,
};

export const KitStatesVerifying: Story = {
    render: () => <KitCodeScreen {...codeProps} code="ABCD-EFGH-JKLM" result={KitCodeResult.Verifying} />,
};

export const KitStatesRefused: Story = {
    render: () => <KitCodeScreen {...codeProps} code="ABCD-EFGH-JKLM" result={KitCodeResult.Refused} />,
};

export const KitStatesUnreadable: Story = {
    render: () => <KitCodeScreen {...codeProps} code="ABCD-EFGH-JKLM" result={KitCodeResult.Unreadable} />,
};

export const KitStatesPasswordNotSaved: Story = {
    render: () => <KitNewPasswordScreen {...newPasswordProps} result={KitPasswordResult.Failed} />,
};
