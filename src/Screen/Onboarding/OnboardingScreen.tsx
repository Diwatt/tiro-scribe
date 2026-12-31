import { zodResolver } from '@hookform/resolvers/zod';
import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useEffect } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization/Localization';
import { OnboardingState } from '@/ViewModel/Onboarding/OnboardingState';
import { type OnboardingFormInput, OnboardingSchema } from '@/ViewModel/Onboarding/OnboardingSchema';
import { OnboardingStep } from '@/ViewModel/Onboarding/Value/OnboardingStep';
import { PaperInk } from '@/theme/PaperInk';
import { RecoveryKitStepScreen } from './RecoveryKitStepScreen';
import { VaultStepScreen } from './VaultStepScreen';
import { VoiceStepScreen } from './VoiceStepScreen';

export interface OnboardingScreenProps {
    onBack?: () => void;
}

/**
 * Onboarding wizard: vault (languages + master password), voice calibration, recovery kit.
 * The former practice-profile step is gone; any leftover Profile step falls back to the vault.
 */
export const OnboardingScreen = observer(({ onBack }: OnboardingScreenProps): React.JSX.Element => {
    const { locale } = useLocalization();
    const onboarding = Container.get(OnboardingState);
    const step = onboarding.step$.get() ?? OnboardingStep.Account;
    const stepPosition = OnboardingState.getStepPosition(step);
    const total = OnboardingState.VISIBLE_STEPS.length;

    const methods = useForm<OnboardingFormInput>({
        defaultValues: { ...OnboardingSchema.defaults, language: locale },
        resolver: zodResolver(OnboardingSchema.form),
        mode: 'onSubmit',
    });

    useEffect(() => {
        onboarding.reset();
    }, [onboarding]);

    return (
        <FormProvider {...methods}>
            <KeyboardAvoidingView style={STYLES.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
                {step === OnboardingStep.Voice ? (
                    <VoiceStepScreen step={stepPosition} total={total} />
                ) : step === OnboardingStep.Recovery ? (
                    <RecoveryKitStepScreen step={stepPosition} total={total} />
                ) : (
                    <VaultStepScreen step={stepPosition} total={total} onBack={onBack} />
                )}
            </KeyboardAvoidingView>
        </FormProvider>
    );
});

const STYLES = StyleSheet.create({
    root: { flex: 1, backgroundColor: PaperInk.PAPER },
});
