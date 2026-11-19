import { TiroScribeException } from './TiroScribeException';

/** Which vault-restore step failed; the State maps it to the localized message. */
export enum VaultRestoreFailure {
    NoVault = 'no_vault',
    InvalidCode = 'invalid_code',
    PersistenceFailed = 'persistence_failed',
}

export class VaultRestoreException extends TiroScribeException {
    public constructor(
        public readonly failure: VaultRestoreFailure,
        message: string,
        originalError?: Error,
    ) {
        super(message, `vault_restore_${failure}`, originalError);
        this.name = 'VaultRestoreException';
    }
}
