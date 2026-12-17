import type { Options } from '@mikro-orm/core';
import type { SqlEntityManager } from '@mikro-orm/sql';
import { MikroORM, SqliteDriver } from '@mikro-orm/sql';
import initSqlJs from 'sql.js';
import type { AppLogger } from '@/Core/AppLogger';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import { SqlJsDialect } from './SqlJsDialect';

/** Fresh in-memory MikroORM instance backed by sql.js (WASM, no native binary). */
export async function createSqlJsOrm(entities: Options['entities']) {
    const engine = await initSqlJs();

    return MikroORM.init({
        driver: SqliteDriver,
        entities,
        dbName: ':memory:',
        driverOptions: new SqlJsDialect(engine),
        allowGlobalContext: true,
    });
}

export const migrationQueueOf = (orm: { em: { fork: () => SqlEntityManager } }): DatabaseWriteQueue =>
    new DatabaseWriteQueue(() => orm.em.fork());

export const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;
