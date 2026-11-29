/**
 * DatabaseKeyEncryption – Encrypts the SQLCipher database key under the vault
 * unlock secrets: once under the master password, once under the recovery code
 * (EncryptedDatabaseKey). Builds and rotates the keyfile content; the file
 * itself is owned by DatabaseKeyfile (cf. docs/AUTH_GATED_BOOT.md).
 */

import { Container } from '@/Core/Container';
import { Cryptography } from './Cryptography';
import { DatabaseKeyfile, type DatabaseKeyfileContent } from './DatabaseKeyfile';
import { EncryptedDatabaseKey } from './EncryptedDatabaseKey';
import { RecoveryCode } from './RecoveryCode';

/** Input for building the keyfile content at vault creation. */
export interface DatabaseKeyfileCreateInput {
    dbKey: string;
    password: string;
    recoveryCode: string;
    therapistUuid: string;
}

export class DatabaseKeyEncryption {
    private static readonly PASSWORD_SALT_TAG = 'dbkey_password';
    private static readonly RECOVERY_SALT_TAG = 'dbkey_recovery';

    public constructor(
        private readonly crypto: Cryptography,
        private readonly recovery: RecoveryCode,
    ) {}

    /** Builds the keyfile content at vault creation: the dbKey encrypted under password + recovery code. */
    public create(input: DatabaseKeyfileCreateInput): DatabaseKeyfileContent {
        const passwordSalt = this.crypto.salt(input.therapistUuid, DatabaseKeyEncryption.PASSWORD_SALT_TAG);
        const recoverySalt = this.crypto.salt(input.therapistUuid, DatabaseKeyEncryption.RECOVERY_SALT_TAG);

        return {
            version: DatabaseKeyfile.VERSION,
            slots: {
                password: this.encryptedPasswordKey(input.dbKey, input.password, passwordSalt),
                recovery: this.encryptedRecoveryKey(input.dbKey, input.recoveryCode, recoverySalt),
            },
        };
    }

    /** Re-encrypts the password slot under a new password; the recovery slot is untouched. */
    public changePassword(content: DatabaseKeyfileContent, dbKey: string, newPassword: string): DatabaseKeyfileContent {
        return {
            ...content,
            slots: {
                ...content.slots,
                password: this.encryptedPasswordKey(dbKey, newPassword, content.slots.password.salt),
            },
        };
    }

    /** Decrypts the dbKey with the password; null when the password is wrong. */
    public decryptWithPassword(content: DatabaseKeyfileContent, password: string): string | null {
        const encryptedKey = content.slots.password;

        return encryptedKey.decrypt(this.crypto.keyFromPassword(password, encryptedKey.salt), this.crypto);
    }

    /** Decrypts the dbKey with the recovery code; null when the code is wrong. */
    public decryptWithRecoveryCode(content: DatabaseKeyfileContent, recoveryCode: string): string | null {
        const encryptedKey = content.slots.recovery;

        return encryptedKey.decrypt(this.recovery.keyFromCode(recoveryCode, encryptedKey.salt), this.crypto);
    }

    private encryptedPasswordKey(dbKeyHex: string, password: string, salt: string): EncryptedDatabaseKey {
        return EncryptedDatabaseKey.encrypt(dbKeyHex, this.crypto.keyFromPassword(password, salt), salt, this.crypto);
    }

    private encryptedRecoveryKey(dbKeyHex: string, recoveryCode: string, salt: string): EncryptedDatabaseKey {
        return EncryptedDatabaseKey.encrypt(dbKeyHex, this.recovery.keyFromCode(recoveryCode, salt), salt, this.crypto);
    }
}

Container.register(
    DatabaseKeyEncryption,
    () => new DatabaseKeyEncryption(Container.get(Cryptography), Container.get(RecoveryCode)),
);
