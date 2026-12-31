import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { AppRouter } from '@/Core/AppRouter';
import { Container } from '@/Core/Container';
import { RoutePath } from '@/Navigation';
import { KitNewPasswordScreen } from '@/Screen';
import { KitRecoveryState } from '@/ViewModel/Start/KitRecovery/KitRecoveryState';

/**
 * Kit new-password route – replaces the forgotten master password after an
 * accepted kit code (Expo Router). Logic lives in
 * src/ViewModel/Start/KitRecovery/KitRecoveryState.ts.
 */
const KitNewPasswordRoute = observer(function KitNewPasswordRoute(): React.JSX.Element | null {
    const state = Container.get(KitRecoveryState);
    const view = state.newPasswordView$.get();
    const hasGuardedEntry = useRef(false);

    useEffect(() => {
        return () => state.reset();
    }, [state]);

    useEffect(() => {
        if (hasGuardedEntry.current) {
            return;
        }
        hasGuardedEntry.current = true;
        if (!state.isCodeVerified$.get()) {
            Container.get(AppRouter).replace(RoutePath.KIT_CODE);
        }
    }, [state]);

    if (!state.isCodeVerified$.get()) {
        return null;
    }

    return (
        <KitNewPasswordScreen
            password={view.password}
            confirmation={view.confirmation}
            strength={view.strength.progress}
            strengthLabel={view.strength.label}
            result={view.result}
            validationError={view.validationError}
            onPasswordChange={(value) => state.setPassword(value)}
            onConfirmationChange={(value) => state.setConfirmation(value)}
            onBack={() => state.openCodeEntry()}
            onSubmit={() => void state.saveNewPassword()}
        />
    );
});

export default KitNewPasswordRoute;
