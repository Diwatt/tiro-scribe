import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useCallback } from 'react';
import { useFormContext } from 'react-hook-form';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { VaultStepLayout } from '@/Screen/Onboarding/VaultStepLayout';
import { LanguageOption } from '@/ViewModel/Onboarding/Value/LanguageOption';
import { PracticeLanguage } from '@/ViewModel/Onboarding/Value/PracticeLanguage';
import type { OnboardingFormInput } from '@/ViewModel/Onboarding/OnboardingSchema';
import { OnboardingState } from '@/ViewModel/Onboarding/OnboardingState';

interface Props {
    step: number;
    total: number;
    onBack?: () => void;
}

/** Onboarding step 1: working language + master password, bound to the onboarding form. */
export const VaultStepScreen = observer(function VaultStepScreen({ step, total, onBack }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const { watch, setValue, handleSubmit, formState } = useFormContext<OnboardingFormInput>();
    const onboarding = Container.get(OnboardingState);
    const isBusy = onboarding.account.isBusy$.get();
    const accountError = onboarding.account.error$.get();
    const password = watch('password');
    const selected = watch('language');
    const strength = onboarding.account.getPasswordStrengthView(password);
    const languages = PracticeLanguage.CODES.map((code) => new LanguageOption(code, LL.languageName[code]()));

    const selectLanguage = useCallback(
        (code: string) => {
            setValue('language', code, { shouldValidate: true });
        },
        [setValue],
    );

    const errors = formState.errors;
    const fieldError = [errors.language, errors.email, errors.password, errors.confirmPassword].find(
        (error) => error?.message,
    )?.message;
    const submit = handleSubmit((data) => onboarding.account.submit(data, data.language));

    return (
        <VaultStepLayout
            step={step}
            total={total}
            languages={languages}
            selectedLanguage={selected}
            email={watch('email')}
            password={password}
            confirmation={watch('confirmPassword')}
            strength={strength.progress}
            strengthLabel={strength.label}
            error={accountError ?? fieldError}
            isBusy={isBusy}
            onSelectLanguage={selectLanguage}
            onEmailChange={(value) => setValue('email', value, { shouldValidate: formState.isSubmitted })}
            onPasswordChange={(value) => setValue('password', value, { shouldValidate: formState.isSubmitted })}
            onConfirmationChange={(value) =>
                setValue('confirmPassword', value, { shouldValidate: formState.isSubmitted })
            }
            onBack={onBack}
            onSubmit={() => void submit()}
        />
    );
});
