/**
 * OnboardingSchema – Zod schemas, inferred types, and default form data for the onboarding wizard.
 */

import { z } from 'zod';

export class OnboardingSchema {
    public static readonly PASSWORD_MIN_LENGTH = 8;

    public static readonly defaults: z.infer<typeof OnboardingSchema.form> = {
        language: 'fr',
        qualifications: [],
        experience: '',
        methods: [],
        email: '',
        password: '',
        confirmPassword: '',
        recoveryCodeSaveConfirmed: false,
    };

    public static readonly formBase = z.object({
        language: z.string().min(1, 'Please select a language.'),
        qualifications: z.array(z.string()),
        experience: z
            .string()
            .transform((s) => s.trim())
            .refine((v) => v === '' || /^\d+$/.test(v), 'Enter a number.'),
        methods: z.array(z.string()),
        email: z.string().trim().min(1, 'Please enter your email.').email('Invalid email address.'),
        password: z.string().min(OnboardingSchema.PASSWORD_MIN_LENGTH, 'Password must be at least 8 characters.'),
        confirmPassword: z.string(),
        recoveryCodeSaveConfirmed: z.boolean().optional(),
    });

    public static readonly form = OnboardingSchema.formBase.refine((data) => data.password === data.confirmPassword, {
        message: 'Passwords do not match.',
        path: ['confirmPassword'],
    });
}

export type OnboardingFormInput = z.infer<typeof OnboardingSchema.form>;
