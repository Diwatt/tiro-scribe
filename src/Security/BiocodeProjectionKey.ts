import { Container } from '@/Core/Container';
import { Database } from '@/Database/Database';
import { Cryptography } from './Cryptography';

/**
 * BiocodeProjectionKey - the deterministic projection key of the voice
 * biometrics, derived from the database key held in RAM after unlock with a
 * fixed domain-separation tag. No key material is persisted anywhere: the
 * derivation is rebuilt identically on every unlock.
 */
export class BiocodeProjectionKey {
    public static readonly DERIVATION_TAG = 'scribe:voice-biocode-projection:v1';

    public constructor(private readonly crypto: Cryptography) {}

    /** The projection key derived from a database key. */
    public deriveFromDbKey(dbKey: string): string {
        return this.crypto.hash(`${BiocodeProjectionKey.DERIVATION_TAG}:${dbKey}`);
    }

    /** The projection key of the unlocked database, or null while it is locked. */
    public getDerivedKey(): string | null {
        try {
            return this.deriveFromDbKey(Database.getDatabaseKey());
        } catch {
            return null;
        }
    }
}

Container.register(BiocodeProjectionKey, () => new BiocodeProjectionKey(Container.get(Cryptography)));
