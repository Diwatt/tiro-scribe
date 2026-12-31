/**
 * QueueItemRepository tests: findProcessable returns pending and failed items
 * still under their retry limit, in scheduling order (priority first, then
 * creation order), whatever the order the two status queries come back in.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { Encounter } from '@/Entity/Encounter';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { ExecutionMode } from '@/Entity/Value/ExecutionMode';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';

dayjs.extend(utc);

describe('QueueItemRepository', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let repository: QueueItemRepository;

    const makeItem = (step: StepKey, createdAt: string, priority = 1): QueueItem => {
        const item = QueueItem.createForStep(
            encounter.getUuid(),
            '/audio/session.dat',
            step,
            CursorUnit.SegmentIndex,
            ExecutionMode.Background,
        );
        item.setCreatedAt(dayjs.utc(createdAt));
        item.setPriority(priority);

        return item;
    };

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await em.persist(encounter);
        await em.flush();

        repository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const stepOf = async (key: StepKey): Promise<QueueItem | null> =>
        (await repository.findOne({ encounterId: encounter.getUuid(), step: key })) as QueueItem | null;

    it('findProcessable keeps pending and failed items under the retry budget', async () => {
        const pending = makeItem(StepKey.Vad, '2026-01-01T00:00:00Z');
        const failedRetryLeft = makeItem(StepKey.AsrSegmentPlanning, '2026-01-02T00:00:00Z');
        failedRetryLeft.setStatus(QueueItemStatus.Failed);
        failedRetryLeft.setNbRetries(1);
        const failedExhausted = makeItem(StepKey.Asr, '2026-01-03T00:00:00Z');
        failedExhausted.setStatus(QueueItemStatus.Failed);
        failedExhausted.setNbRetries(3);
        const completed = makeItem(StepKey.Prosody, '2026-01-04T00:00:00Z');
        completed.setStatus(QueueItemStatus.Completed);
        for (const item of [pending, failedRetryLeft, failedExhausted, completed]) {
            await repository.persist(item);
        }

        const steps = (await repository.findProcessable()).map((item) => item.getStep());

        expect(steps).toEqual([StepKey.Vad, StepKey.AsrSegmentPlanning]);
    });

    it('orders by priority first, then creation order', async () => {
        const lowPriority = makeItem(StepKey.Vad, '2026-01-01T00:00:00Z', 1);
        const highPriorityLate = makeItem(StepKey.AsrSegmentPlanning, '2026-02-01T00:00:00Z', 5);
        const highPriorityEarly = makeItem(StepKey.Asr, '2026-01-05T00:00:00Z', 5);
        await repository.persist(lowPriority);
        await repository.persist(highPriorityLate);
        await repository.persist(highPriorityEarly);

        const steps = (await repository.findProcessable()).map((item) => item.getStep());

        expect(steps).toEqual([StepKey.Asr, StepKey.AsrSegmentPlanning, StepKey.Vad]);
    });

    it('countUnfinishedItems counts the processable items and the reserved job', async () => {
        const pending = makeItem(StepKey.Vad, '2026-01-01T00:00:00Z');
        const running = makeItem(StepKey.AsrSegmentPlanning, '2026-01-02T00:00:00Z');
        running.setStatus(QueueItemStatus.Running);
        const failedRetryLeft = makeItem(StepKey.Asr, '2026-01-03T00:00:00Z');
        failedRetryLeft.setStatus(QueueItemStatus.Failed);
        failedRetryLeft.setNbRetries(1);
        const failedExhausted = makeItem(StepKey.Prosody, '2026-01-04T00:00:00Z');
        failedExhausted.setStatus(QueueItemStatus.Failed);
        failedExhausted.setNbRetries(3);
        const completed = makeItem(StepKey.EncounterSummary, '2026-01-05T00:00:00Z');
        completed.setStatus(QueueItemStatus.Completed);
        for (const item of [pending, running, failedRetryLeft, failedExhausted, completed]) {
            await repository.persist(item);
        }

        expect(await repository.countUnfinishedItems()).toBe(3);
    });

    it('isProcessable covers pending and failed items under the retry budget', async () => {
        const pending = makeItem(StepKey.Vad, '2026-01-01T00:00:00Z');
        const running = makeItem(StepKey.AsrSegmentPlanning, '2026-01-02T00:00:00Z');
        running.setStatus(QueueItemStatus.Running);
        await repository.persist(pending);
        await repository.persist(running);

        expect((await stepOf(StepKey.Vad))?.isProcessable).toBe(true);
        expect((await stepOf(StepKey.AsrSegmentPlanning))?.isProcessable).toBe(false);
    });

    it('countEncountersWithUnfinishedWork counts each encounter once and skips completed queues', async () => {
        const therapist2 = new Therapist({});
        await orm.em.persist(therapist2);
        const doneEncounter = new Encounter({ encryptedAudioPaths: ['/audio/done.dat'], therapistId: therapist2.uuid });
        await orm.em.persist(doneEncounter);
        await orm.em.flush();

        const pending = makeItem(StepKey.Vad, '2026-01-01T00:00:00Z');
        const running = makeItem(StepKey.AsrSegmentPlanning, '2026-01-02T00:00:00Z');
        running.setStatus(QueueItemStatus.Running);
        await repository.persist(pending);
        await repository.persist(running);
        for (const step of [StepKey.Vad, StepKey.AsrSegmentPlanning, StepKey.Asr]) {
            const item = QueueItem.createForStep(
                doneEncounter.getUuid(),
                '/audio/done.dat',
                step,
                CursorUnit.SegmentIndex,
                ExecutionMode.Background,
            );
            item.setStatus(QueueItemStatus.Completed);
            await repository.persist(item);
        }

        expect(await repository.countEncountersWithUnfinishedWork()).toBe(1);
    });
    it('findEncounterIdsWithUnfinishedWork lists each unfinished encounter once, oldest queued first', async () => {
        const olderEncounter = new Encounter({ encryptedAudioPaths: ['/audio/older.dat'], therapistId: encounter.getTherapistId() });
        const doneEncounter = new Encounter({ encryptedAudioPaths: ['/audio/done.dat'], therapistId: encounter.getTherapistId() });
        await orm.em.persist(olderEncounter);
        await orm.em.persist(doneEncounter);
        await orm.em.flush();
        const queue = (encounterId: string, step: StepKey, createdAt: string, status: QueueItemStatus): QueueItem => {
            const item = QueueItem.createForStep(encounterId, '/audio/x.dat', step, CursorUnit.Ms, ExecutionMode.Background);
            item.setCreatedAt(dayjs.utc(createdAt));
            item.setStatus(status);

            return item;
        };
        await repository.persist(queue(encounter.getUuid(), StepKey.Vad, '2026-01-03T00:00:00Z', QueueItemStatus.Running));
        await repository.persist(queue(encounter.getUuid(), StepKey.Asr, '2026-01-04T00:00:00Z', QueueItemStatus.Pending));
        await repository.persist(queue(olderEncounter.getUuid(), StepKey.Vad, '2026-01-01T00:00:00Z', QueueItemStatus.Failed));
        await repository.persist(queue(doneEncounter.getUuid(), StepKey.Vad, '2026-01-02T00:00:00Z', QueueItemStatus.Completed));

        expect(await repository.findEncounterIdsWithUnfinishedWork()).toEqual([
            olderEncounter.getUuid(),
            encounter.getUuid(),
        ]);
    });

    it('findByEncounters returns the items of the requested encounters only', async () => {
        const otherEncounter = new Encounter({
            encryptedAudioPaths: ['/audio/other.dat'],
            therapistId: encounter.getTherapistId(),
        });
        await orm.em.persist(otherEncounter);
        await orm.em.flush();
        await repository.persist(makeItem(StepKey.Vad, '2026-01-01T00:00:00Z'));
        await repository.persist(makeItem(StepKey.Asr, '2026-01-02T00:00:00Z'));
        await repository.persist(
            QueueItem.createForStep(
                otherEncounter.getUuid(),
                '/audio/other.dat',
                StepKey.Vad,
                CursorUnit.Ms,
                ExecutionMode.Background,
            ),
        );

        const items = await repository.findByEncounters([encounter.getUuid()]);

        expect(items).toHaveLength(2);
        expect(items.every((item) => item.getEncounterId() === encounter.getUuid())).toBe(true);
    });

    it('findByEncounters returns nothing without encounter ids', async () => {
        await repository.persist(makeItem(StepKey.Vad, '2026-01-01T00:00:00Z'));

        expect(await repository.findByEncounters([])).toEqual([]);
    });
});
