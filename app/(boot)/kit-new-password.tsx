import { observer } from '@legendapp/state/react';
import { useRouter } from 'expo-router';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { Container } from '@/Core/Container';
import { KitNewPasswordScreen } from '@/Screen';
import { KitRecoveryState } from '@/State/Start/KitRecoveryState';
import { PasswordStrengthFormatter } from '@/ViewData';

/**
 * Kit new-password route – replaces the forgotten master password after an
 * accepted kit code (Expo Router). Logic lives in src/State/Start/KitRecoveryState.ts.
 */
const KitNewPasswordRoute = observer(function KitNewPasswordRoute(): React.JSX.Element | null {
    const router = useRouter();
    const state = Container.get(KitRecoveryState);
    const reading = Container.get(PasswordStrengthFormatter).getReading(state.password.get());
    const hasGuardedEntry = useRef(false);

    useEffect(() => {
        return () => state.reset();
    }, [state]);

    useEffect(() => {
        if (hasGuardedEntry.current) {
            return;
        }
        hasGuardedEntry.current = true;
        if (!state.isCodeVerified.get()) {
            router.replace('/kit-code');
        }
    }, [state, router]);

    if (!state.isCodeVerified.get()) {
        return null;
    }

    return (
        <KitNewPasswordScreen
            password={state.password.get()}
            confirmation={state.confirmation.get()}
            strength={reading.progress}
            strengthLabel={reading.label}
            result={state.passwordResult.get()}
            validationError={state.validationError.get()}
            onPasswordChange={(value) => state.setPassword(value)}
            onConfirmationChange={(value) => state.setConfirmation(value)}
            onSubmit={() => void state.saveNewPassword()}
        />
    );
});

export default KitNewPasswordRoute;
