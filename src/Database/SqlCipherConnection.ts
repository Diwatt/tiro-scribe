/**
 * SqlCipherConnection – Opens an expo-sqlite connection encrypted with SQLCipher:
 * applies the RAM-held key as the very first statement on the connection. The
 * key comes from the caller — decrypted from the keyfile after user auth, or
 * generated in RAM during onboarding (cf. docs/AUTH_GATED_BOOT.md). The
 * database file stays unreadable on disk without that key. Build-time
 * invariants (cipher active, FTS5 available) are verified on dev startups
 * only; production ships the committed, verified gradle config.
 */

import { File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { FileEraser } from '@/Core/FileEraser';
import { DatabaseException } from '@/Exception';

export class SqlCipherConnection {
    private static readonly errorCodeFts5Unavailable = 'DATABASE_FTS5_UNAVAILABLE';
    private static readonly errorCodeNotEncrypted = 'DATABASE_NOT_ENCRYPTED';
    private static readonly errorCodeKeyInvalid = 'DATABASE_KEY_INVALID';

    public static async open(databaseName: string, dbKeyHex: string): Promise<SQLiteDatabase> {
        // useNewConnection: expo-sqlite caches connections by path in-process and happily
        // hands back a closed one after close+delete (hot Reset / recovery wipe), which
        // then fails every statement with "Access to closed resource". A fresh native
        // connection per open keeps reopen-after-wipe working in the same process.
        const database = await openDatabaseAsync(databaseName, { useNewConnection: true });

        // SQLCipher: the key must be the very first statement on the connection.
        await database.execAsync(`PRAGMA key = "x'${dbKeyHex}'"`);
        await SqlCipherConnection.verifyKey(database);

        if (__DEV__) {
            await SqlCipherConnection.verifyBuild(database);
        }

        return database;
    }

    /** Whether the encrypted database file exists on disk (recovery-path check). */
    public static async exists(databaseName: string): Promise<boolean> {
        return SqlCipherConnection.getDatabaseFile(databaseName).exists;
    }

    /** Bytes the encrypted database takes on disk, WAL/SHM sidecars included; absent files weigh 0. */
    public static getDiskSizeOf(databaseName: string): number {
        const basePath = SqlCipherConnection.getDatabaseFile(databaseName).uri;

        return [basePath, `${basePath}-wal`, `${basePath}-shm`].reduce((total, uri) => {
            const file = new File(uri);

            return total + (file.exists ? file.size : 0);
        }, 0);
    }

    /** Deletes the database file and its WAL/SHM sidecars — recovery path only:
     * a stale WAL left behind would corrupt the next database created under the
     * same name. Idempotent: sidecars may simply not exist. */
    public static async deleteDatabaseFiles(databaseName: string): Promise<void> {
        const basePath = SqlCipherConnection.getDatabaseFile(databaseName).uri;
        FileEraser.eraseIfPresent(basePath);
        FileEraser.eraseIfPresent(`${basePath}-wal`);
        FileEraser.eraseIfPresent(`${basePath}-shm`);
    }

    /**
     * Probes encrypted page 1: a wrong key fails here with SQLITE_NOTADB instead of
     * surfacing later as an opaque error during the ORM startup.
     */
    private static async verifyKey(database: SQLiteDatabase): Promise<void> {
        try {
            await database.getFirstAsync<{ schema_version: number }>('PRAGMA schema_version');
        } catch (error: unknown) {
            throw new DatabaseException(
                'Database key does not match the encrypted database file.',
                SqlCipherConnection.errorCodeKeyInvalid,
                error instanceof Error ? error : undefined,
            );
        }
    }

    private static async verifyBuild(database: SQLiteDatabase): Promise<void> {
        const cipher = await database.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
        if (cipher == null || cipher.cipher_version.length === 0) {
            throw new DatabaseException(
                'SQLCipher is not active on this connection: the database would be stored in plaintext.',
                SqlCipherConnection.errorCodeNotEncrypted,
            );
        }

        try {
            await database.execAsync('CREATE VIRTUAL TABLE IF NOT EXISTS temp.fts5_probe USING fts5(content)');
            await database.execAsync('DROP TABLE IF EXISTS temp.fts5_probe');
        } catch (_error: unknown) {
            throw new DatabaseException(
                'FTS5 is unavailable in this SQLite build: the hybrid lexical search requires it.',
                SqlCipherConnection.errorCodeFts5Unavailable,
            );
        }
    }

    private static getDatabaseFile(databaseName: string): File {
        return new File(Paths.document, 'SQLite', databaseName);
    }
}
