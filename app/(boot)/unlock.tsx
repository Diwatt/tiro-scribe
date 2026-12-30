/**
 * Unlock route – Auth-gated boot: the password decrypts the keyfile and opens
 * the database (Expo Router). Logic lives in src/ViewModel/Start/Unlock/UnlockState.ts.
 */

import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { Container } from '@/Core/Container';
import { UnlockScreen } from '@/Screen';
import { UnlockState } from '@/ViewModel/Start/Unlock/UnlockState';

const UnlockRoute = observer(function UnlockRoute(): React.JSX.Element {
    const unlock = Container.get(UnlockState);
    const view = unlock.view$.get();

    useEffect(() => {
        void unlock.unlockWithBiometryIfAvailable();
    }, [unlock]);

    return (
        <UnlockScreen
            isPasswordFieldVisible={view.action.isPasswordFieldVisible}
            isBiometricPrimary={view.action.isBiometricPrimary}
            primaryLabel={view.action.primaryLabel}
            hasPasswordLink={view.action.hasPasswordLink}
            password={view.password}
            error={view.error}
            isRecoveryOffered={view.isRecoveryOffered}
            isBusy={view.isBusy}
            onPasswordChange={(value) => unlock.setPassword(value)}
            onSubmit={() => void unlock.unlock()}
            onBiometric={() => void unlock.unlockWithBiometry()}
            onRevealPassword={() => unlock.revealPassword()}
            onForgotPassword={() => unlock.openForgotPassword()}
            onOpenRecovery={() => unlock.openVaultRecovery()}
        />
    );
});

export default UnlockRoute;
