/**
 * FormValidator – Validation for the onboarding wizard. Uses OnboardingSchema for form shape.
 */

import type { ZodType } from 'zod';
import type { OnboardingFormData } from './OnboardingSchema';
import { OnboardingSchema } from './OnboardingSchema';
import type { ValidationResult } from './OnboardingStep';

export type ProfileStepData = Pick<OnboardingFormData, 'language' | 'qualifications' | 'experience' | 'methods'>;

export type OnboardingValidationScope = 'profile' | 'form';

export class FormValidator {
    public validate(data: OnboardingFormData, scope: OnboardingValidationScope = 'form'): ValidationResult {
        if (scope === 'profile') {
            return this.validateProfile(data);
        }
        return this.runValidation(data, OnboardingSchema.form);
    }

    public validateProfile(data: ProfileStepData): ValidationResult {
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
