import { Cryptography } from '@/Security/Cryptography';
import { DatabaseKeyCipher } from '@/Security/DatabaseKeyCipher';
import { DatabaseKeyfileStore } from '@/Security/DatabaseKeyfileStore';
import { RecoveryCode } from '@/Security/RecoveryCode';

describe('DatabaseKeyCipher', () => {
    const crypto = new Cryptography();
    const recovery = new RecoveryCode();
    const keyEncryption = new DatabaseKeyCipher(crypto, recovery);
    const keyfile = new DatabaseKeyfileStore();

    const dbKey = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b8550';
    const password = 'correct-horse-42';
    const wrongPassword = 'wrong-password';
    const recoveryCode = 'ABCD-EFGH-JKLM';
    const wrongCode = 'WXYZ-9876-5432';
    const therapistUuid = 'thera-1';

    const createContent = () =>
        keyEncryption.create({
            dbKey,
            password,
            recoveryCode,
            therapistUuid,
        });

    describe('create + decrypt round-trip', () => {
        it('decrypts the dbKey with the password after a disk round-trip', () => {
            const content = keyfile.parse(JSON.stringify(createContent()));

            expect(keyEncryption.decryptWithPassword(content, password)).toBe(dbKey);
        });

        it('decrypts the dbKey with the recovery code after a disk round-trip', () => {
            const content = keyfile.parse(JSON.stringify(createContent()));

            expect(keyEncryption.decryptWithRecoveryCode(content, recoveryCode)).toBe(dbKey);
        });

        it('never carries the dbKey in clear in the serialized content', () => {
            const json = JSON.stringify(createContent());

            expect(json).not.toContain(dbKey);
        });
    });

    describe('decryptWithPassword', () => {
        it('returns null on a wrong password', () => {
            const content = createContent();

            expect(keyEncryption.decryptWithPassword(content, wrongPassword)).toBeNull();
        });
    });

    describe('decryptWithRecoveryCode', () => {
        it('returns null on a wrong recovery code', () => {
            const content = createContent();

            expect(keyEncryption.decryptWithRecoveryCode(content, wrongCode)).toBeNull();
        });
    });

    describe('biometry slot', () => {
        it('carries the native-wrapped dbKey through a disk round-trip', () => {
            const alias = keyEncryption.createBiometryAlias();
            const content = keyfile.parse(JSON.stringify(keyEncryption.withBiometrySlot(createContent(), alias, 'native-ciphertext')));

            expect(content.slots.biometry).toEqual({ alias, encrypted: 'native-ciphertext' });
            expect(keyEncryption.decryptWithPassword(content, password)).toBe(dbKey);
        });

        it('generates distinct aliases per enrollment', () => {
            expect(keyEncryption.createBiometryAlias()).not.toBe(keyEncryption.createBiometryAlias());
        });

        it('revokes the slot while the password and recovery slots keep working', () => {
            const withBiometry = keyEncryption.withBiometrySlot(createContent(), 'scribe_biometry_1', 'native-ciphertext');
            const revoked = keyEncryption.revokeBiometrySlot(withBiometry);

            expect(revoked.slots.biometry).toBeUndefined();
            expect(keyEncryption.decryptWithPassword(revoked, password)).toBe(dbKey);
            expect(keyEncryption.decryptWithRecoveryCode(revoked, recoveryCode)).toBe(dbKey);
        });
    });

    describe('changePassword', () => {
        it('decrypts the dbKey with the new password and no longer with the old one', () => {
            const content = createContent();
            const rotated = keyEncryption.changePassword(content, dbKey, 'new-password-99');

            expect(keyEncryption.decryptWithPassword(rotated, 'new-password-99')).toBe(dbKey);
            expect(keyEncryption.decryptWithPassword(rotated, password)).toBeNull();
        });

        it('keeps the recovery slot working untouched', () => {
            const content = createContent();
            const rotated = keyEncryption.changePassword(content, dbKey, 'new-password-99');

            expect(keyEncryption.decryptWithRecoveryCode(rotated, recoveryCode)).toBe(dbKey);
        });

        it('still never carries the dbKey in clear in the serialized content', () => {
            const rotated = keyEncryption.changePassword(createContent(), dbKey, 'new-password-99');

            expect(JSON.stringify(rotated)).not.toContain(dbKey);
        });
    });
});
