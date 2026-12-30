import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity/Therapist';
import type { CreateTherapistInput } from '@/Security/TherapistAccount';
import { TherapistAccount } from '@/Security/TherapistAccount';
import { PasswordStrengthFormatter } from '@/ViewModel/Start/PasswordStrengthFormatter';
import type { PasswordStrengthView } from '@/ViewModel/Start/Value/PasswordStrengthView';
import { AbstractState } from './AbstractState';
import type { OnboardingFormInput } from './OnboardingSchema';
import type { AccountSuccessCallback } from './OnboardingStep';

export interface AccountCreationResult {
    therapist: Therapist;
    recoveryCode: string;
    password: string;
}

export class AccountState extends AbstractState {
    private onSuccess?: AccountSuccessCallback;

    public constructor(
        logger: AppLogger,
        private readonly therapistAccount: TherapistAccount,
        private readonly passwordStrengthFormatter: PasswordStrengthFormatter,
    ) {
        super(logger);
    }

    /** The master-password gauge of the typed password, shared with the vault recovery. */
    public getPasswordStrengthView(password: string): PasswordStrengthView {
        return this.passwordStrengthFormatter.getView(password);
    }

    public setOnSuccess(handler: AccountSuccessCallback): void {
        this.onSuccess = handler;
    }

    public async submit(data: OnboardingFormInput, defaultLanguageTag: string): Promise<void> {
        await this.runAsyncAction(async () => {
            const input = this.buildAccountInput(data, defaultLanguageTag);
            const { therapist, artifacts } = this.therapistAccount.create(input);

            if (this.onSuccess) {
                this.onSuccess({ therapist, recoveryCode: artifacts.recoveryCode, password: data.password });
            }
        });
    }

    private buildAccountInput(data: OnboardingFormInput, defaultLanguageTag: string): CreateTherapistInput {
        return {
            email: data.email,
            password: data.password,
            defaultLanguageTag,
            qualifications: Array.isArray(data.qualifications) ? data.qualifications : [],
            experience: String(data.experience ?? '').trim(),
            methods: Array.isArray(data.methods) ? data.methods : [],
        };
    }
}

// the state classes are registered in their own module to keep the DI
// configuration next to the implementation.  callers just `Container.get`.
Container.register(AccountState, () => {
    const logger = Container.get(AppLogger);
    const therapistAccount = Container.get(TherapistAccount);
    return new AccountState(logger, therapistAccount, Container.get(PasswordStrengthFormatter));
});
