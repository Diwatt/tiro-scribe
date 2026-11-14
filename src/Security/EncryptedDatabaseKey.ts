import { Cryptography } from './Cryptography';

/**
 * EncryptedDatabaseKey – The SQLCipher database key encrypted under a key
 * derived from one unlock secret (password or recovery code), stored with the
 * salt that derivation used. The database key never reaches the disk in clear:
 * it is encrypted once under the password and once under the recovery code
 * (cf. docs/AUTH_GATED_BOOT.md).
 */
export class EncryptedDatabaseKey {
    public constructor(
        public readonly salt: string,
        public readonly encrypted: string,
    ) {}

    /** Encrypts the database key under an already-derived key-encryption key. */
    public static encrypt(
        dbKeyHex: string,
        derivedKeyHex: string,
        salt: string,
        crypto: Cryptography,
    ): EncryptedDatabaseKey {
        return new EncryptedDatabaseKey(salt, crypto.encrypt(dbKeyHex, derivedKeyHex));
    }

    /** Decrypts the database key with an already-derived key-encryption key.
     * Returns null only on a GCM authentication failure (wrong derived key);
     * any other error propagates — an internal crypto failure must never be
     * mistaken for a rejected secret. */
    public decrypt(derivedKeyHex: string, crypto: Cryptography): string | null {
        try {
            return crypto.decrypt(this.encrypted, derivedKeyHex);
        } catch (error: unknown) {
            if (Cryptography.isAuthenticationFailure(error)) {
                return null;
            }
            throw error;
        }
    }
}
