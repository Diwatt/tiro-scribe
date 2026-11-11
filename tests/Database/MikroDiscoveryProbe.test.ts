/**
 * Probe: does MikroORM v7 discovery accept the PRODUCTION entity classes
 * (defineEntity + subclass) over node:sqlite? Runs both variants so the
 * difference (if any) is local to the test entity declaration.
 */

import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import { MetadataError, defineEntity, p } from '@mikro-orm/core';
import { v4 as uuidv4 } from 'uuid';
import { ExpoDialect } from 'kysely-expo';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Therapist } from '@/Entity';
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

describe('MikroORM discovery probe', () => {
    let tempDir: string;

    beforeEach(() => {
        tempDir = mkdtempSync(join(tmpdir(), 'tiro-discovery-'));
    });

    afterEach(() => {
        rmSync(tempDir, { recursive: true, force: true });
    });

    it('discovers the PRODUCTION entity classes', async () => {
        const orm = await MikroORM.init({
            driver: SqliteDriver,
            entities: ENTITY_CLASSES,
            dbName: join(tempDir, 'prod.sqlite'),
            driverOptions: new ExpoDialect({
                // SAFETY: test shim over node:sqlite, real surface is expo-sqlite's SQLiteDatabase.
                database: new NodeSqliteDatabase(join(tempDir, 'prod.sqlite')) as unknown as SQLiteDatabase,
            }),
            allowGlobalContext: true,
        });
        await orm.schema.update();
        const nbTherapists = await orm.em.count(Therapist);
        await orm.close(true);
        expect(nbTherapists).toBe(0);
    });

    it('rejects a defineEntity subclass declared inline (REGISTRY only holds the generated class)', async () => {
        const ProbeSchema = defineEntity({
            name: 'InlineProbe',
            tableName: 'inline_probes',
            properties: {
                uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
                label: p.text(),
            },
        });

        class InlineProbe extends ProbeSchema.class {
            public constructor(data: { label: string }) {
                super();
                this.label = data.label;
            }
        }

        // MikroORM v7 resolves entities through EntitySchema.REGISTRY, which only ever
        // holds the auto-generated class; subclasses are invisible to discovery.
        // Production and tests must always pass ENTITY_CLASSES, never inline subclasses.
        await expect(
            MikroORM.init({
                driver: SqliteDriver,
                entities: [InlineProbe],
                dbName: join(tempDir, 'inline.sqlite'),
                driverOptions: new ExpoDialect({
                    // SAFETY: test shim over node:sqlite, real surface is expo-sqlite's SQLiteDatabase.
                    database: new NodeSqliteDatabase(join(tempDir, 'inline.sqlite')) as unknown as SQLiteDatabase,
                }),
                allowGlobalContext: true,
            }),
        ).rejects.toThrow(MetadataError);
    });
});
