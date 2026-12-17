import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useCallback, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { Container } from '@/Core/Container';
import { RecoveryKitStepScreen } from '@/Screen/Start/RecoveryKitStepScreen';
import type { OnboardingFormInput } from '@/State/Onboarding';
import { OnboardingState } from '@/State/Onboarding/OnboardingState';

interface Props {
    step: number;
    total: number;
}

/** Onboarding recovery step bound to RecoveryKitStepState (PDF kit, clipboard, finalize). */
export const StepRecovery = observer(function StepRecovery({ step, total }: Props): React.JSX.Element {
    const { watch, setValue } = useFormContext<OnboardingFormInput>();
    const onboarding = Container.get(OnboardingState);
    const recovery = onboarding.recovery;
    const isStored = Boolean(watch('recoveryCodeSaveConfirmed'));
    const [isCopied, setIsCopied] = useState(false);
    const codeGroups = recovery.recoveryCode.get().split(/[\s-]+/).filter(Boolean);

    const handleCopy = useCallback(async () => {
        await recovery.copyRecoveryCodeToClipboard();
        setIsCopied(true);
    }, [recovery]);

    return (
        <RecoveryKitStepScreen
            step={step}
            total={total}
            codeGroups={codeGroups}
            isStored={isStored}
            isCopied={isCopied}
            isBiometryOn={recovery.isBiometryRequested.get()}
            error={recovery.error.get()}
            onToggleStored={() => setValue('recoveryCodeSaveConfirmed', !isStored)}
            onToggleBiometry={() => recovery.isBiometryRequested.set(!recovery.isBiometryRequested.get())}
            onPrint={() => recovery.generateAndShareRecoveryKit()}
            onCopy={handleCopy}
            onContinue={() => recovery.finalize(isStored)}
        />
    );
});
