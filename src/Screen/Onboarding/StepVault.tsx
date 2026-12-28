import { observer } from '@legendapp/state/react';
import type React from 'react';
import { useCallback } from 'react';
import { useFormContext } from 'react-hook-form';
import { Container } from '@/Core/Container';
import { useLocalization } from '@/Localization';
import { VaultStepScreen } from '@/Screen/Start/VaultStepScreen';
import type { OnboardingFormInput } from '@/State/Onboarding';
import { OnboardingState } from '@/State/Onboarding/OnboardingState';
import { LanguageOption, PasswordStrengthFormatter, PracticeLanguage } from '@/ViewData';

interface Props {
    step: number;
    total: number;
}

/** Onboarding step 1: working language + master password, bound to the onboarding form. */
export const StepVault = observer(function StepVault({ step, total }: Props): React.JSX.Element {
    const { LL } = useLocalization();
    const { watch, setValue, handleSubmit, formState } = useFormContext<OnboardingFormInput>();
    const onboarding = Container.get(OnboardingState);
    const isBusy = onboarding.account.isBusy.get();
    const accountError = onboarding.account.error.get();
    const password = watch('password');
    const selected = watch('language');
    const strength = Container.get(PasswordStrengthFormatter).getReading(password);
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
        <VaultStepScreen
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
            onSubmit={() => void submit()}
        />
    );
});
