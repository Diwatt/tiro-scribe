/**
 * Schema sync safety: MikroORM's default schema.update() DROPS tables it does
 * not know (probe_survival, raw diagnostic tables). The production boot must
 * use safe: true to keep the sync additive. These tests pin both behaviors so a
 * MikroORM upgrade cannot silently regress the production call.
 */

import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import { ExpoDialect } from 'kysely-expo';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ENTITY_CLASSES } from '@/Entity';

jest.mock('expo-sqlite', () => ({}));

type SqliteLikeDatabase = {
    execSync(sql: string): void;
    getAllAsync(sql: string, params: unknown[]): Promise<Array<Record<string, unknown>>>;
    runAsync(sql: string, params: unknown[]): Promise<{ changes: number | bigint; lastInsertRowId: number | bigint }>;
    closeAsync(): Promise<void>;
};

class NodeSqliteDatabase implements SqliteLikeDatabase {
    private readonly db: DatabaseSync;

    public constructor(file: string) {
        this.db = new DatabaseSync(file);
    }

    public execSync(sql: string): void {
        this.db.exec(sql);
    }

    public async getAllAsync(sql: string, params: unknown[]): Promise<Array<Record<string, unknown>>> {
        return this.db.prepare(sql).all(...(params as never[])) as Array<Record<string, unknown>>;
    }

    public async runAsync(sql: string, params: unknown[]): Promise<{ changes: number | bigint; lastInsertRowId: number | bigint }> {
        const result = this.db.prepare(sql).run(...(params as never[]));
        return { changes: result.changes, lastInsertRowId: Number(result.lastInsertRowid) };
    }

    public async closeAsync(): Promise<void> {
        this.db.close();
    }
}

describe('schema sync vs unknown tables', () => {
    let tempDir: string;
    let databaseFile: string;

    const initOrm = async (wrapper: NodeSqliteDatabase, safe: boolean): Promise<MikroORM> => {
        const orm = await MikroORM.init({
            driver: SqliteDriver,
            entities: ENTITY_CLASSES,
            dbName: databaseFile,
            driverOptions: new ExpoDialect({
                // SAFETY: test shim over node:sqlite, real surface is expo-sqlite's SQLiteDatabase.
                database: wrapper as unknown as SQLiteDatabase,
            }),
            allowGlobalContext: true,
        });
        if (safe) {
            await orm.schema.update({ safe: true });
        } else {
            await orm.schema.update();
        }
        return orm;
    };

    beforeEach(() => {
        tempDir = mkdtempSync(join(tmpdir(), 'tiro-schema-sync-'));
        databaseFile = join(tempDir, 'probe.sqlite');
    });

    afterEach(() => {
        rmSync(tempDir, { recursive: true, force: true });
    });

    it('keeps an unknown raw table across the production safe schema sync and reopen', async () => {
        const wrapper = new NodeSqliteDatabase(databaseFile);
        const orm = await initOrm(wrapper, true);

        await wrapper.runAsync('CREATE TABLE IF NOT EXISTS probe_survival (id TEXT PRIMARY KEY, at TEXT)', []);
        await wrapper.runAsync("INSERT OR REPLACE INTO probe_survival (id, at) VALUES ('probe-cycle1', 'probe-cycle1')", []);
        await orm.close(true);

        const reopened = new NodeSqliteDatabase(databaseFile);
        const orm2 = await initOrm(reopened, true);
        const rows = await reopened.getAllAsync('SELECT count(*) AS nb FROM probe_survival', []);
        await orm2.close(true);

        expect(rows[0]?.nb).toBe(1);
    });

    it('documents that the default schema sync drops unknown tables (why safe: true is required)', async () => {
        const wrapper = new NodeSqliteDatabase(databaseFile);
        const orm = await initOrm(wrapper, true);

        await wrapper.runAsync('CREATE TABLE IF NOT EXISTS probe_survival (id TEXT PRIMARY KEY, at TEXT)', []);
        await wrapper.runAsync("INSERT OR REPLACE INTO probe_survival (id, at) VALUES ('probe-cycle1', 'probe-cycle1')", []);
        await orm.close(true);

        const reopened = new NodeSqliteDatabase(databaseFile);
        const orm2 = await initOrm(reopened, false);
        await expect(reopened.getAllAsync('SELECT count(*) AS nb FROM probe_survival', [])).rejects.toThrow(/no such table/i);
        await orm2.close(true);
    });
});
