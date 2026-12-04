/**
 * VaultAlreadyPresentException - a vault already exists on disk (keyfile and/or
 * database) but a fresh vault creation was requested. Defense in depth: the
 * existing vault may hold the only copy of the session data — reset must be an
 * explicit user action (OrphanVaultResetState), never a silent overwrite.
 */

import { TiroScribeException } from './TiroScribeException';

export class VaultAlreadyPresentException extends TiroScribeException {
    public constructor(message: string, context?: Record<string, unknown>) {
        super(message, 'VAULT_ALREADY_PRESENT', undefined, context);
        this.name = 'VaultAlreadyPresentException';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, VaultAlreadyPresentException);
        }
    }
}
