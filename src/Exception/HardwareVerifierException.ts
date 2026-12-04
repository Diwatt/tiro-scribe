/**
 * HardwareVerifierException - Exception for hardware verifier configuration/validation errors.
 *
 * Extends TiroScribeException so invalid min-version config (e.g. unparseable semver)
 * is distinct from generic errors.
 */

import { TiroScribeException } from './TiroScribeException';

export class HardwareVerifierException extends TiroScribeException {
    /** Error code when a minimum OS version string is not parseable as semver. */
    public static readonly invalidMinVersion = 'INVALID_MIN_VERSION' as const;

    public constructor(message: string, code: string, originalError?: Error, context?: Record<string, unknown>) {
        super(message, code, originalError, context);
        this.name = 'HardwareVerifierException';

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, HardwareVerifierException);
        }
    }
}
