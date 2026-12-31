/**
 * FormValidator – Validation for the onboarding wizard. Uses OnboardingSchema for form shape.
 */

import type { ZodType } from 'zod';
import { Container } from '@/Core/Container';
import type { OnboardingFormInput } from './OnboardingSchema';
import { OnboardingSchema } from './OnboardingSchema';

/** The outcome of one schema validation: success, or the form and field errors. */
export type ValidationResult =
    | { success: true }
    | { success: false; errors: { formErrors: string[]; fieldErrors: Record<string, string[] | undefined> } };

export type ProfileStepInput = Pick<OnboardingFormInput, 'language' | 'qualifications' | 'experience' | 'methods'>;

export type OnboardingValidationScope = 'profile' | 'form';

export class FormValidator {
    public validate(data: OnboardingFormInput, scope: OnboardingValidationScope = 'form'): ValidationResult {
        if (scope === 'profile') {
            return this.validateProfile(data);
        }
        return this.runValidation(data, OnboardingSchema.form);
    }

    public validateProfile(data: ProfileStepInput): ValidationResult {
        const profileSchema = OnboardingSchema.formBase.pick({
            language: true,
            qualifications: true,
            experience: true,
            methods: true,
        });
        return this.runValidation(data, profileSchema);
    }

    private runValidation(data: unknown, schema: ZodType): ValidationResult {
        const result = schema.safeParse(data);
        if (result.success) {
            return { success: true };
        }
        return { success: false, errors: result.error.flatten() };
    }
}

Container.register(FormValidator, () => new FormValidator());
