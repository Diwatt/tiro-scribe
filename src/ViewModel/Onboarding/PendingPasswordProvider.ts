/** Read access to the clear master password held during onboarding, needed once
 * at finalize to write the database keyfile (cf. docs/AUTH_GATED_BOOT.md). */
export interface PendingPasswordProvider {
    getPendingPassword(): string | null;
}
