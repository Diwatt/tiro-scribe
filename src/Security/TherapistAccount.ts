

import { v4 as uuidv4 } from 'uuid';
import { Container } from '@/Core/Container';
import { Therapist } from '@/Entity/Therapist';
import { Cryptography } from '@/Security/Cryptography';
import { RecoveryCode } from '@/Security/RecoveryCode';

/** Input for creating a therapist; caller maps form/data to this shape. */
export interface CreateTherapistInput {
    email: string;
    password: string;
    defaultLanguageTag: string;
    qualifications: string[];
    experience: string;
    methods: string[];
}

export interface CreateTherapistResult {
    therapist: Therapist;
    artifacts: { recoveryCode: string };
}

/**
 * TherapistAccount: creates Therapist entities (crypto + recovery).
 * Holds heavy cryptographic logic so Therapist stays a pure domain object.
 */
export class TherapistAccount {
    public constructor(
        private readonly crypto: Cryptography,
        private readonly recovery: RecoveryCode,
    ) {}

    /** Creates a therapist; the vault slots are written by the onboarding finalize. */
    public create(input: CreateTherapistInput): CreateTherapistResult {
        const uuid = uuidv4();
        const recoveryCode = this.recovery.create();

        const passwordHash = this.crypto.hash(input.password);
        const recoveryCodeHash = this.crypto.hash(recoveryCode);

        const qualifications = input.qualifications.length > 0 ? input.qualifications.join(',') : null;
        const years = Number.parseInt(input.experience.trim(), 10);
        const yearsOfExperience = Number.isNaN(years) ? null : years;
        const methods = input.methods.length > 0 ? input.methods.join(',') : null;

        const therapist = new Therapist({
            uuid,
            email: input.email,
            name: null,
            passwordHash,
            biometricKeyAlias: null,
            recoveryCodeHash,
            defaultLanguageTag: input.defaultLanguageTag,
            biocode: [],
            qualification: qualifications,
            yearsOfExperience,
            therapyMethod: methods,
        });

        return { therapist, artifacts: { recoveryCode } };
    }
}

Container.register(
    TherapistAccount,
    () => new TherapistAccount(Container.get(Cryptography), Container.get(RecoveryCode)),
);
