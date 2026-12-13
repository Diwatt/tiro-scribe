import { defineEntity, p } from '@mikro-orm/core';
import initSqlJs from 'sql.js';
import { v4 as uuidv4 } from 'uuid';
import { Database } from '@/Database/Database';
import { DatabaseWriteQueue } from '@/Database/DatabaseWriteQueue';
import { SqlJsDialect } from '../helpers/SqlJsDialect';

const ProbeSchema = defineEntity({
    name: 'Probe',
    tableName: 'probes',
    properties: {
        uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
    },
});

class Probe extends ProbeSchema.class {}

ProbeSchema.setClass(Probe);

describe('concurrent writers on the single connection', () => {
    afterEach(async () => {
        await Database.close();
    });

    it('a fire-and-forget write issued inside a foreign transaction segment survives its rollback', async () => {
        const engine = await initSqlJs();
        await Database.initialize({ dialect: new SqlJsDialect(engine), entities: [ProbeSchema], dbKey: 'd'.repeat(64) });
        const writeQueue = new DatabaseWriteQueue();

        const seeded = new Probe();
        seeded.uuid = uuidv4();
        await writeQueue.run((entityManager) => entityManager.upsert(seeded));

        const escaped = new Probe();
        escaped.uuid = uuidv4();
        let escapeRun: Promise<void> = Promise.resolve();
        // Production shape: the migration unit (SchemaMigrator) and the
        // fire-and-forget boot/enqueue write of the pipeline overlap. The queue
        // keeps the escaped write OUT of the segment: it waits for its turn, and
        // the rollback of the segment cannot own its rows.
        const segment = writeQueue.run((entityManager) =>
            entityManager.transactional(async (transactionEntityManager) => {
                await transactionEntityManager.execute('pragma user_version = 1');
                escapeRun = writeQueue
                    .run((escapeEntityManager) => escapeEntityManager.upsert(escaped))
                    .then(() => undefined);
                await transactionEntityManager.execute('pragma user_version = 2');
                // the segment fails after the escaped write was issued inside it
                throw new Error('migration failed');
            }),
        );
        await expect(segment).rejects.toThrow('migration failed');

        // the escaped write resolved: its caller believes the row is stored
        await expect(escapeRun).resolves.toBeUndefined();

        // and the row really survived: a foreign transaction never owns
        // another writer's rows
        expect(await writeQueue.run((entityManager) => entityManager.findOne(Probe, { uuid: escaped.uuid }))).not.toBeNull();
        expect(await writeQueue.run((entityManager) => entityManager.findOne(Probe, { uuid: seeded.uuid }))).not.toBeNull();
    });

    it('serializes the transaction segments of two queued write units', async () => {
        const engine = await initSqlJs();
        await Database.initialize({ dialect: new SqlJsDialect(engine), entities: [ProbeSchema], dbKey: 'd'.repeat(64) });
        const writeQueue = new DatabaseWriteQueue();
        const order: string[] = [];
        const unit = (label: string): Promise<void> =>
            writeQueue.run((entityManager) =>
                entityManager.transactional(async () => {
                    order.push(`${label}:begin`);
                    await new Promise((resolve) => setTimeout(resolve, 10));
                    order.push(`${label}:end`);
                }),
            );

        await Promise.all([unit('first'), unit('second')]);

        // one BEGIN/COMMIT at a time on the single connection: the second
        // segment opens only once the first one closed
        expect(order).toEqual(['first:begin', 'first:end', 'second:begin', 'second:end']);
    });
});
