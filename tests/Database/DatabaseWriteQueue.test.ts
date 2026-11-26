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

const makeProbe = (): Probe => {
    const probe = new Probe();
    probe.uuid = uuidv4();

    return probe;
};

describe(DatabaseWriteQueue, () => {
    let writeQueue: DatabaseWriteQueue;

    beforeEach(async () => {
        const engine = await initSqlJs();
        await Database.initialize({ dialect: new SqlJsDialect(engine), entities: [ProbeSchema], dbKey: 'd'.repeat(64) });
        writeQueue = new DatabaseWriteQueue();
    });

    afterEach(async () => {
        await Database.close();
    });

    const delay = (durationMs: number): Promise<void> =>
        new Promise((resolve) => {
            setTimeout(resolve, durationMs);
        });

    it('serializes the writes in issue order, whatever their durations', async () => {
        const order: string[] = [];
        const slow = writeQueue.run(async () => {
            await delay(20);
            order.push('slow');

            return 'slow';
        });
        const fast = writeQueue.run(async () => {
            order.push('fast');

            return 'fast';
        });

        expect(await slow).toBe('slow');
        expect(await fast).toBe('fast');
        expect(order).toEqual(['slow', 'fast']);
    });

    it('hands every write its own fork: two units never share an entity reference', async () => {
        const seeded = makeProbe();
        await writeQueue.run((entityManager) => entityManager.upsert(seeded));

        let referenceInFirstUnit: Probe | null = null;
        await writeQueue.run(async (entityManager) => {
            referenceInFirstUnit = await entityManager.findOne(Probe, { uuid: seeded.uuid });
        });
        await writeQueue.run(async (entityManager) => {
            const referenceInSecondUnit = await entityManager.findOne(Probe, { uuid: seeded.uuid });

            expect(referenceInSecondUnit).not.toBe(referenceInFirstUnit);
        });
    });

    it('a flush of one stream never writes the pending entity of another stream', async () => {
        const entityManager = Database.getEntityManager();
        const pendingOfStreamA = makeProbe();
        entityManager.persist(pendingOfStreamA); // stream A: persisted, not ready

        await writeQueue.run((streamBEntityManager) => streamBEntityManager.flush()); // stream B flushes

        // the fork's empty unit of work saw nothing of stream A: the row is
        // still absent — stream A writes through the queue like everyone else
        expect(await writeQueue.run((em) => em.findOne(Probe, { uuid: pendingOfStreamA.uuid }))).toBeNull();
    });

    it('documents the hazard removed: a flush on the shared entity manager writes another stream pending entity', async () => {
        const entityManager = Database.getEntityManager();
        const pendingOfStreamA = makeProbe();
        entityManager.persist(pendingOfStreamA); // stream A: persisted, not ready

        await entityManager.flush(); // stream B flushes the shared unit of work

        // the shared flush carried stream A's entity out: this is the silent
        // cross-stream write the forked queue units removed
        expect(await entityManager.findOne(Probe, { uuid: pendingOfStreamA.uuid })).not.toBeNull();
    });

    it('a write inside the queue that calls further writes never deadlocks: the fork owns them', async () => {
        const insideTransaction = makeProbe();
        const afterTransaction = makeProbe();

        await writeQueue.run(async (entityManager) => {
            await entityManager.transactional(async (transactionEntityManager) => {
                transactionEntityManager.persist(insideTransaction);
                await transactionEntityManager.flush(); // the flush inside em.transactional
                await transactionEntityManager.execute('pragma user_version = 7');
            });
            // further writes of the same unit, still on the fork
            const found = await entityManager.findOne(Probe, { uuid: insideTransaction.uuid });
            expect(found).not.toBeNull();
            await entityManager.upsert(afterTransaction);
        });

        expect(await writeQueue.run((entityManager) => entityManager.findOne(Probe, { uuid: afterTransaction.uuid }))).not.toBeNull();
    });

    it('keeps working after a rejecting write: the failure stays with its own caller', async () => {
        await expect(
            writeQueue.run(async () => {
                throw new Error('boom');
            }),
        ).rejects.toThrow('boom');

        const seeded = makeProbe();
        await writeQueue.run((entityManager) => entityManager.upsert(seeded));

        expect(await writeQueue.run((entityManager) => entityManager.findOne(Probe, { uuid: seeded.uuid }))).not.toBeNull();
    });
});
