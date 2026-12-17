import { v4 as uuidv4 } from 'uuid';
import { Container } from '@/Core/Container';
import { Cryptography } from './Cryptography';
import { type DatabaseKeyfileContent, DatabaseKeyfileStore } from './DatabaseKeyfileStore';
import { EncryptedDatabaseKey } from './EncryptedDatabaseKey';
import { RecoveryCode } from './RecoveryCode';

/** Input for building the keyfile content at vault creation. */
export interface DatabaseKeyfileCreateInput {
    dbKey: string;
    password: string;
    recoveryCode: string;
    therapistUuid: string;
}

/**
 * DatabaseKeyCipher – Encrypts the SQLCipher database key under the vault
 * unlock secrets: once under the master password, once under the recovery code
 * (EncryptedDatabaseKey). Builds and rotates the keyfile content; the file
 * itself is owned by DatabaseKeyfileStore (cf. docs/AUTH_GATED_BOOT.md).
 */
export class DatabaseKeyCipher {
    private static readonly PASSWORD_SALT_TAG = 'dbkey_password';
    private static readonly RECOVERY_SALT_TAG = 'dbkey_recovery';

    public constructor(
        private readonly crypto: Cryptography,
        private readonly recovery: RecoveryCode,
    ) {}

    /** Builds the keyfile content at vault creation: the dbKey encrypted under password + recovery code. */
    public create(input: DatabaseKeyfileCreateInput): DatabaseKeyfileContent {
        const passwordSalt = this.crypto.salt(input.therapistUuid, DatabaseKeyCipher.PASSWORD_SALT_TAG);
        const recoverySalt = this.crypto.salt(input.therapistUuid, DatabaseKeyCipher.RECOVERY_SALT_TAG);

        return {
            version: DatabaseKeyfileStore.VERSION,
            slots: {
                password: this.encryptedPasswordKey(input.dbKey, input.password, passwordSalt),
                recovery: this.encryptedRecoveryKey(input.dbKey, input.recoveryCode, recoverySalt),
            },
        };
    }

    /** A fresh biometric slot alias (the hardware keystore entry name). */
    public createBiometryAlias(): string {
        return `scribe_biometry_${uuidv4()}`;
    }

    /** Adds the biometry slot the native side produced: [encrypted] is the dbKey
     * wrapped under the hardware-gated key stored vault-side. */
    public withBiometrySlot(content: DatabaseKeyfileContent, alias: string, encrypted: string): DatabaseKeyfileContent {
        return {
            ...content,
            slots: {
                ...content.slots,
                biometry: { alias, encrypted },
            },
        };
    }

    /** Drops the biometry slot; the password and recovery slots are untouched. */
    public revokeBiometrySlot(content: DatabaseKeyfileContent): DatabaseKeyfileContent {
        return {
            ...content,
            slots: {
                password: content.slots.password,
                recovery: content.slots.recovery,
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
    DatabaseKeyCipher,
    () => new DatabaseKeyCipher(Container.get(Cryptography), Container.get(RecoveryCode)),
);
