import type { Meta, StoryObj } from '@storybook/react-native';
import { KitCodeScreen } from '../../src/Screen/Start/KitCodeScreen';
import { KitMissingScreen } from '../../src/Screen/Start/KitMissingScreen';
import { KitNewPasswordScreen } from '../../src/Screen/Start/KitNewPasswordScreen';
import { RecoveryCode } from '../../src/Security';
import { KitCodeResult } from '../../src/ViewModel/Start/KitRecovery/Value/KitCodeResult';
import { KitPasswordResult } from '../../src/ViewModel/Start/KitRecovery/Value/KitPasswordResult';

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

const renderCode = (code: string, result = KitCodeResult.Idle) => (
    <KitCodeScreen
        {...codeProps}
        code={code}
        codeGroups={RecoveryCode.getDisplayGroups(code)}
        isCodeValid={RecoveryCode.isValidCode(code)}
        result={result}
    />
);

export const KitCode: Story = {
    render: () => renderCode('ABCD-EFGH-JKLM'),
};

export const KitCodePartial: Story = {
    render: () => renderCode('ABCD-EF'),
};

export const KitNewPassword: Story = {
    render: () => <KitNewPasswordScreen {...newPasswordProps} />,
};

export const KitMissing: Story = {
    render: () => <KitMissingScreen onEnterCode={NOOP} onRetryPassword={NOOP} onResetVault={NOOP} />,
};

export const KitStatesVerifying: Story = {
    render: () => renderCode('ABCD-EFGH-JKLM', KitCodeResult.Verifying),
};

export const KitStatesRefused: Story = {
    render: () => renderCode('ABCD-EFGH-JKLM', KitCodeResult.Refused),
};

export const KitStatesUnreadable: Story = {
    render: () => renderCode('ABCD-EFGH-JKLM', KitCodeResult.Unreadable),
};

export const KitStatesPasswordNotSaved: Story = {
    render: () => <KitNewPasswordScreen {...newPasswordProps} result={KitPasswordResult.Failed} />,
};
