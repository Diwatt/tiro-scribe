import { CryptoEngine } from '@/Security/CryptoEngine';
import { EncryptedDatabaseKey } from '@/Security/EncryptedDatabaseKey';

describe('EncryptedDatabaseKey', () => {
    const crypto = new CryptoEngine();
    const dbKey = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b8550';
    const salt = 'scribe_password_unit-test';
    const keyHex = crypto.keyFromPassword('correct-horse-42', salt);
    const wrongKeyHex = crypto.keyFromPassword('wrong-password', salt);

    it('round-trips the dbKey with the matching derived key', () => {
        const slot = EncryptedDatabaseKey.encrypt(dbKey, keyHex, salt, crypto);

        expect(slot.decrypt(keyHex, crypto)).toBe(dbKey);
    });

    it('returns null when the derived key fails the GCM authentication', () => {
        const slot = EncryptedDatabaseKey.encrypt(dbKey, keyHex, salt, crypto);

        expect(slot.decrypt(wrongKeyHex, crypto)).toBeNull();
    });

    it('propagates internal CryptoEngine failures instead of reporting a rejected key', () => {
        const slot = new EncryptedDatabaseKey(salt, 'dmFsaWQtY2lwaGVydGV4dA==');
        const crashing = {
            decrypt: () => {
                throw new TypeError('QuickCrypto crashed');
            },
        } as unknown as CryptoEngine;

        expect(() => slot.decrypt(keyHex, crashing)).toThrow(TypeError);
    });
});
