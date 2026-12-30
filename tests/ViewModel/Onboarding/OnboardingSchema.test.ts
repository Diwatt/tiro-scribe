import { OnboardingSchema } from '@/ViewModel/Onboarding/OnboardingSchema';

describe('Onboarding OnboardingSchema', () => {
    const vault = {
        ...OnboardingSchema.defaults,
        language: 'fr',
        email: 'practice@example.org',
        password: 'long-enough-passphrase',
        confirmPassword: 'long-enough-passphrase',
    };

    it('accepts the vault step without practice profile fields', () => {
        expect(OnboardingSchema.form.safeParse(vault).success).toBe(true);
    });

    it('rejects mismatching passwords', () => {
        const result = OnboardingSchema.form.safeParse({ ...vault, confirmPassword: 'something-else' });
        expect(result.success).toBe(false);
    });

    it('rejects an empty language', () => {
        expect(OnboardingSchema.form.safeParse({ ...vault, language: '' }).success).toBe(false);
    });

    it('still rejects a non numeric experience when one is given', () => {
        expect(OnboardingSchema.form.safeParse({ ...vault, experience: 'eight' }).success).toBe(false);
    });
});
