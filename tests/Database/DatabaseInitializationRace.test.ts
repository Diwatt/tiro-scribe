import { defineEntity, p } from '@mikro-orm/core';
import initSqlJs from 'sql.js';
import { v4 as uuidv4 } from 'uuid';
import type { Dialect, DatabaseIntrospector, Driver, QueryCompiler } from 'kysely';
import { SqliteAdapter, SqliteIntrospector, SqliteQueryCompiler } from 'kysely';
import type { Kysely } from 'kysely';
import type { SqlJsStatic } from 'sql.js';
import { Database } from '@/Database/Database';
import { SqlJsDriver } from '../helpers/SqlJsDriver';

const ProbeSchema = defineEntity({
    name: 'Probe',
    tableName: 'probes',
    properties: {
        uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
    },
});

class Probe extends ProbeSchema.class {}

ProbeSchema.setClass(Probe);

/** One sql.js connection shared by every Kysely client built from this dialect:
 * the production shape (a single expo-sqlite handle), where two concurrent
 * boots would race their migrations on the same connection. */
class SharedSqlJsDialect implements Dialect {
    private readonly driver: Driver;

    public constructor(engine: SqlJsStatic) {
        this.driver = new SqlJsDriver(engine);
    }

    public createAdapter(): SqliteAdapter {
        return new SqliteAdapter();
    }

    public createDriver(): Driver {
        return this.driver;
    }

    // biome-ignore lint/suspicious/noExplicitAny: Dialect.createIntrospector receives Kysely<any> by contract
    public createIntrospector(db: Kysely<any>): DatabaseIntrospector {
        return new SqliteIntrospector(db);
    }

    public createQueryCompiler(): QueryCompiler {
        return new SqliteQueryCompiler();
    }
}

describe('database initialization race', () => {
    afterEach(async () => {
        await Database.close();
    });

    it('shares one initialization between two concurrent boot callers', async () => {
        const engine = await initSqlJs();
        const dialect = new SharedSqlJsDialect(engine);

        const [first, second] = await Promise.all([
            Database.initialize({ dialect, entities: [ProbeSchema], dbKey: 'd'.repeat(64) }),
            Database.initialize({ dialect, entities: [ProbeSchema], dbKey: 'd'.repeat(64) }),
        ]);

        expect(first).toBe(second);
        expect(Database.getInstance()).toBe(first);
    });
});
