jest.mock('@/Database/Database', () => ({
    Database: { getDatabaseKey: jest.fn() },
}));

import { Database } from '@/Database/Database';
import { BiocodeProjectionKey } from '@/Security/BiocodeProjectionKey';
import { Cryptography } from '@/Security/Cryptography';

const crypto = new Cryptography();
const projectionKey = new BiocodeProjectionKey(crypto);

const DB_KEY = 'a'.repeat(64);

describe('BiocodeProjectionKey', () => {
    it('derives deterministically from the database key', () => {
        expect(projectionKey.deriveFromDbKey(DB_KEY)).toBe(projectionKey.deriveFromDbKey(DB_KEY));
    });

    it('derives a different key from a different database key', () => {
        expect(projectionKey.deriveFromDbKey(DB_KEY)).not.toBe(projectionKey.deriveFromDbKey('b'.repeat(64)));
    });

    it('separates the domain from the plain hash of the database key', () => {
        const derived = projectionKey.deriveFromDbKey(DB_KEY);

        expect(derived).not.toBe(DB_KEY);
        expect(derived).not.toBe(crypto.hash(DB_KEY));
        expect(derived).toBe(crypto.hash(`${BiocodeProjectionKey.DERIVATION_TAG}:${DB_KEY}`));
    });

    it('reads the derived key from the unlocked database key', () => {
        (Database.getDatabaseKey as jest.Mock).mockReturnValue(DB_KEY);

        expect(projectionKey.getDerivedKey()).toBe(projectionKey.deriveFromDbKey(DB_KEY));
    });

    it('returns null while the database is locked', () => {
        (Database.getDatabaseKey as jest.Mock).mockImplementation(() => {
            throw new Error('Database key unavailable. The database is not initialized.');
        });

        expect(projectionKey.getDerivedKey()).toBeNull();
    });
});
