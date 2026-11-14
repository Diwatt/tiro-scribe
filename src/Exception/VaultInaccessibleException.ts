/**
 * VaultInaccessibleException - the OS keychain is temporarily unreadable
 * (« accessible after first unlock »): right after a reboot, or while the
 * device sleeps during night processing. Distinct from a missing key: the
 * caller must retry later or defer the work, never reset or re-onboard.
 */

import { TiroScribeException } from './TiroScribeException';

export class VaultInaccessibleException extends TiroScribeException {
    public constructor(message: string, originalError?: Error) {
        super(message, 'VAULT_INACCESSIBLE', originalError);
        this.name = 'VaultInaccessibleException';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, VaultInaccessibleException);
        }
    }
}
