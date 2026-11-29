import { AppLogger } from '@/Core/AppLogger';
import { Container } from '@/Core/Container';
import type { Therapist } from '@/Entity/Therapist';
import { Cryptography, RecoveryCode } from '@/Security';
import { MasterKeyVault } from '@/Security/MasterKeyVault';
import type { CreateTherapistInput } from '@/Security/TherapistAccount';
import { TherapistAccount } from '@/Security/TherapistAccount';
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
        private readonly masterKeyVault: MasterKeyVault,
    ) {
        super(logger);
    }

    public setOnSuccess(handler: AccountSuccessCallback): void {
        this.onSuccess = handler;
    }

    public async submit(data: OnboardingFormInput, defaultLanguageTag: string): Promise<void> {
        await this.runAsyncAction(async () => {
            const input = this.buildAccountInput(data, defaultLanguageTag);
            const crypto = new Cryptography();
            const recovery = new RecoveryCode();
            const forge = new TherapistAccount(crypto, recovery);
            const { therapist, artifacts } = forge.create(input);

            await this.masterKeyVault.save(therapist.uuid, artifacts.masterKey);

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
    const vault = Container.get(MasterKeyVault);
    return new AccountState(logger, vault);
});
