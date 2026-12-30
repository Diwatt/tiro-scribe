import { openDatabaseAsync } from 'expo-sqlite';
import { Container } from '@/Core/Container';
import { AppConfig } from '@/Core/AppConfig';
import type { AppLogger } from '@/Core/AppLogger';
import { ErrorMessage } from '@/Exception';

/**
 * DatabaseSurvivalProbe – durability diagnostic: writes a marker row through a
 * raw SQLCipher connection, outside the ORM Unit of Work, and reads back the
 * accumulated markers plus the therapist row count on every unlock. A boot
 * that keeps the marker while losing ORM rows isolates the loss to the ORM
 * flush transaction; a boot that loses both points at the database file
 * identity itself.
 */
export class DatabaseSurvivalProbe {
    public static async run(dbKeyHex: string, logger: AppLogger): Promise<void> {
        try {
            const database = await openDatabaseAsync(Container.get(AppConfig).databaseName);
            await database.execAsync(`PRAGMA key = "x'${dbKeyHex}'"`);
            await database.execAsync('CREATE TABLE IF NOT EXISTS probe_survival (id TEXT PRIMARY KEY, at TEXT)');
            await database.runAsync('INSERT OR REPLACE INTO probe_survival (id, at) VALUES (?, ?)', [
                DatabaseSurvivalProbe.getMarkerId(),
                DatabaseSurvivalProbe.getMarkerId(),
            ]);
            const markers = await database.getFirstAsync<{ nb: number }>('SELECT count(*) AS nb FROM probe_survival');
            const therapists = await database
                .getFirstAsync<{ nb: number }>('SELECT count(*) AS nb FROM therapists')
                .catch(() => null);
            const tables = await database.getAllAsync<{ name: string }>(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'kysely_%' AND name NOT LIKE 'probe_%'",
            );
            await database.closeAsync();
            logger.debug('[DatabaseSurvivalProbe] state', {
                nbMarkers: markers?.nb ?? null,
                nbTherapists: therapists?.nb ?? null,
                tables: tables.map((table) => table.name).join(','),
            });
        } catch (error: unknown) {
            logger.error('[DatabaseSurvivalProbe] failed', {
                message: ErrorMessage.describe(error),
            });
        }
    }

    private static getMarkerId(): string {
        return `probe-${Date.now().toString(36)}`;
    }
}
