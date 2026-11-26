/**
 * Durability proof test: replays the exact production write path
 * (Database-like init: MikroORM SqliteDriver + kysely-expo ExpoDialect +
 * TherapistRepository.persist -> em.upsert) against a REAL SQLite
 * (node:sqlite, built into Node >= 22) instead of the mocked expo-sqlite.
 * It isolates the native expo-sqlite layer: if rows survive here, the loss
 * lives in expo-sqlite native or the app wiring; if they do not, the bug is
 * reproducible on the Mac.
 */

import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import { ExpoDialect } from 'kysely-expo';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Container } from '@/Core/Container';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import { Therapist } from '@/Entity';
import { ENTITY_CLASSES } from '@/Entity';

jest.mock('expo-sqlite', () => ({}));

type SqliteLikeDatabase = {
    execSync(sql: string): void;
    getAllAsync(sql: string, params: unknown[]): Promise<Array<Record<string, unknown>>>;
    runAsync(sql: string, params: unknown[]): Promise<{ changes: number | bigint; lastInsertRowId: number | bigint }>;
    closeAsync(): Promise<void>;
};

/** Minimal expo-sqlite-compatible surface over the Node built-in SQLite. */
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

describe('kysely-expo durability (real SQLite via node:sqlite)', () => {
    let tempDir: string;
    let databaseFile: string;
    let sqlLog: string[];

    const initOrm = async (wrapper: NodeSqliteDatabase): Promise<MikroORM> => {
        sqlLog = [];
        const orm = await MikroORM.init({
            driver: SqliteDriver,
            entities: ENTITY_CLASSES,
            dbName: databaseFile,
            driverOptions: new ExpoDialect({
                // SAFETY: test shim over node:sqlite, real surface is expo-sqlite's SQLiteDatabase.
                database: wrapper as unknown as SQLiteDatabase,
            }),
            logger: (message: string) => sqlLog.push(message),
            debug: ['query'],
            allowGlobalContext: true,
        });
        await orm.schema.update();
        // the repositories write through the queue: its fork is this test's orm
        Container.register(DatabaseWriteQueue, () => new DatabaseWriteQueue(() => orm.em.fork()));
        return orm;
    };

    beforeEach(() => {
        tempDir = mkdtempSync(join(tmpdir(), 'tiro-durability-'));
        databaseFile = join(tempDir, 'probe.sqlite');
    });

    afterEach(() => {
        rmSync(tempDir, { recursive: true, force: true });
    });

    it('leaves no dangling transaction after the schema sync (Database.initialize equivalent)', async () => {
        const wrapper = new NodeSqliteDatabase(databaseFile);
        const orm = await initOrm(wrapper);

        // A fresh BEGIN succeeding proves no transaction was left open by the schema sync.
        await expect(wrapper.getAllAsync('begin transaction', [])).resolves.toBeDefined();
        await wrapper.getAllAsync('rollback', []);

        await orm.close(true);
    });

    it('keeps a repository.persist (em.upsert) row after the ORM is closed and the file reopened', async () => {
        const orm = await initOrm(new NodeSqliteDatabase(databaseFile));
        const repository = orm.em.getRepository(Therapist);
        const created = await repository.persist(new Therapist({ name: 'survive-me' }));
        await orm.close(true);

        // persist writes in autocommit: em.upsert emits the bare INSERT, no begin/commit pair.
        expect(sqlLog.some((line) => /begin transaction/i.test(line))).toBe(false);
        expect(sqlLog.some((line) => /insert into `therapists`/i.test(line))).toBe(true);

        const reopened = await initOrm(new NodeSqliteDatabase(databaseFile));
        const found = await reopened.em.findOne(Therapist, { uuid: created.uuid });
        await reopened.close(true);

        expect(found).not.toBeNull();
    });

    it('commits an explicit em.transactional block that survives reopen', async () => {
        const orm = await initOrm(new NodeSqliteDatabase(databaseFile));
        const writeQueue = new DatabaseWriteQueue(() => orm.em.fork());
        // the SchemaMigrator shape: the segment writes through its own
        // transaction em — a repository call here would park the connection
        const created = await writeQueue.run((entityManager) =>
            entityManager.transactional(async (transactionEntityManager) => {
                const entity = new Therapist({ name: 'transactional' });
                transactionEntityManager.persist(entity);
                await transactionEntityManager.flush();

                return entity;
            }),
        );
        await orm.close(true);

        const reopened = await initOrm(new NodeSqliteDatabase(databaseFile));
        const found = await reopened.em.findOne(Therapist, { uuid: created.uuid });
        await reopened.close(true);

        expect(found).not.toBeNull();
    });

    it('rollback undoes the row written inside an aborted transaction', async () => {
        const orm = await initOrm(new NodeSqliteDatabase(databaseFile));
        const writeQueue = new DatabaseWriteQueue(() => orm.em.fork());
        await writeQueue
            .run((entityManager) =>
                entityManager.transactional(async (transactionEntityManager) => {
                    const entity = new Therapist({ name: 'to-rollback' });
                    transactionEntityManager.persist(entity);
                    await transactionEntityManager.flush();
                    throw new Error('abort on purpose');
                }),
            )
            .catch(() => null);
        await orm.close(true);

        const reopened = await initOrm(new NodeSqliteDatabase(databaseFile));
        const nbRows = await reopened.em.count(Therapist, { name: 'to-rollback' });
        await reopened.close(true);

        expect(nbRows).toBe(0);
    });

    it('does not swallow write errors (write failures surface as rejections)', async () => {
        const orm = await initOrm(new NodeSqliteDatabase(databaseFile));
        const repository = orm.em.getRepository(Therapist);
        await repository.persist(new Therapist({ name: 'first-write-works' }));
        await orm.close(true);

        // The upsert INSERT carries a RETURNING clause, so the driver routes it through
        // getAllAsync; reads (schema introspection) must keep working during init.
        const failingWrapper = new NodeSqliteDatabase(databaseFile);
        const reads = { getAll: failingWrapper.getAllAsync.bind(failingWrapper), run: failingWrapper.runAsync.bind(failingWrapper) };
        const isWrite = (sql: string): boolean => /\b(insert|update|delete)\b/i.test(sql);
        failingWrapper.getAllAsync = async (sql: string, params: unknown[]) => {
            if (isWrite(sql)) {
                throw new Error('forced write failure');
            }
            return reads.getAll(sql, params);
        };
        failingWrapper.runAsync = async (sql: string, params: unknown[]) => {
            if (isWrite(sql)) {
                throw new Error('forced write failure');
            }
            return reads.run(sql, params);
        };
        const failing = await initOrm(failingWrapper);

        await expect(failing.em.getRepository(Therapist).persist(new Therapist({ name: 'must-fail' }))).rejects.toThrow();

        await failing.close(true);
    });
});
