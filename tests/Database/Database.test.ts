import { defineEntity, p } from '@mikro-orm/core';
import initSqlJs from 'sql.js';
import { v4 as uuidv4 } from 'uuid';
import { Database } from '@/Database/Database';
import { DatabaseException } from '@/Exception';
import { SqlJsDialect } from '../helpers/SqlJsDialect';

class Probe {
    public uuid!: string;
}

const ProbeSchema = defineEntity({
    name: 'Probe',
    tableName: 'probes',
    properties: {
        uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
    },
});

describe('Database (v2)', () => {
    afterEach(async () => {
        await Database.close();
    });

    it('getEntityManager throws DATABASE_NOT_INITIALIZED before initialize', () => {
        expect(() => Database.getEntityManager()).toThrow(DatabaseException);
    });

    it('getDatabaseKey throws DATABASE_KEY_UNAVAILABLE before initialize', () => {
        expect(() => Database.getDatabaseKey()).toThrow(DatabaseException);
    });

    it('initialize is idempotent and returns the same instance', async () => {
        const engine = await initSqlJs();
        const first = await Database.initialize({
            dialect: new SqlJsDialect(engine),
            entities: [ProbeSchema],
            dbKey: 'k'.repeat(64),
        });
        const second = await Database.initialize({
            dialect: new SqlJsDialect(engine),
            entities: [ProbeSchema],
            dbKey: 'k'.repeat(64),
        });
        expect(second).toBe(first);
    });

    it('isInitialized answers whether the ORM is open', async () => {
        const engine = await initSqlJs();
        expect(Database.isInitialized()).toBe(false);

        await Database.initialize({
            dialect: new SqlJsDialect(engine),
            entities: [ProbeSchema],
            dbKey: 'e'.repeat(64),
        });
        expect(Database.isInitialized()).toBe(true);

        await Database.close();
        expect(Database.isInitialized()).toBe(false);
    });

    it('holds the RAM dbKey after initialize', async () => {
        const engine = await initSqlJs();
        await Database.initialize({ dialect: new SqlJsDialect(engine), entities: [ProbeSchema], dbKey: 'a'.repeat(64) });

        expect(Database.getDatabaseKey()).toBe('a'.repeat(64));
    });

    it('reset clears the instance, the RAM key and the root entity manager', async () => {
        const engine = await initSqlJs();
        await Database.initialize({ dialect: new SqlJsDialect(engine), entities: [ProbeSchema], dbKey: 'c'.repeat(64) });

        await Database.reset();

        expect((Database as unknown as { rootEm: unknown }).rootEm).toBeNull();
        expect(() => Database.getEntityManager()).toThrow(DatabaseException);
        expect(() => Database.getDatabaseKey()).toThrow(DatabaseException);
    });

    it('getEntityManager returns a working repository after initialize', async () => {
        const engine = await initSqlJs();
        await Database.initialize({ dialect: new SqlJsDialect(engine), entities: [ProbeSchema], dbKey: 'b'.repeat(64) });

        const probe = new Probe();
        probe.uuid = uuidv4();
        await Database.getEntityManager().upsert(probe);
        expect(await Database.getEntityManager().findOne(Probe, probe.uuid)).not.toBeNull();
    });
});
