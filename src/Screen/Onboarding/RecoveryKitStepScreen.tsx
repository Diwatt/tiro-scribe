import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useCallback, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { Container } from '@/Core/Container';
import { RecoveryKitStepLayout } from '@/Screen/Onboarding/RecoveryKitStepLayout';
import type { OnboardingFormInput } from '@/ViewModel/Onboarding/OnboardingSchema';
import { OnboardingState } from '@/ViewModel/Onboarding/OnboardingState';

interface Props {
    step: number;
    total: number;
}

/** Onboarding recovery step bound to RecoveryKitStepState (PDF kit, clipboard, finalize). */
export const RecoveryKitStepScreen = observer(function RecoveryKitStepScreen({ step, total }: Props): React.JSX.Element {
    const { watch, setValue } = useFormContext<OnboardingFormInput>();
    const onboarding = Container.get(OnboardingState);
    const recovery = onboarding.recovery;
    const isStored = Boolean(watch('recoveryCodeSaveConfirmed'));
    const [isCopied, setIsCopied] = useState(false);
    const codeGroups = recovery.getCodeGroups();

    const handleCopy = useCallback(async () => {
        await recovery.copyRecoveryCodeToClipboard();
        setIsCopied(true);
    }, [recovery]);

    return (
        <RecoveryKitStepLayout
            step={step}
            total={total}
            codeGroups={codeGroups}
            isStored={isStored}
            isCopied={isCopied}
            isBiometryOn={recovery.isBiometryRequested$.get()}
            error={recovery.error$.get()}
            onToggleStored={() => setValue('recoveryCodeSaveConfirmed', !isStored)}
            onToggleBiometry={() => recovery.toggleBiometryRequested()}
            onPrint={() => recovery.generateAndShareRecoveryKit()}
            onCopy={handleCopy}
            onContinue={() => recovery.finalize(isStored)}
        />
    );
});
