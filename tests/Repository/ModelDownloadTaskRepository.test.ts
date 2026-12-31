import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { ModelDownloadTask } from '@/Entity/ModelDownloadTask';
import { ModelDownloadTaskStatus } from '@/Entity/Value/ModelDownloadTaskStatus';
import { createTestOrm } from '../helpers/mikroOrm';

dayjs.extend(utc);

describe('ModelDownloadTaskRepository', () => {
    test('findByCapability filters by capability', async () => {
        const orm = await createTestOrm([ModelDownloadTask]);
        const repo = orm.em.getRepository(ModelDownloadTask);
        await repo.persist(new ModelDownloadTask({ capability: 'asr', language: 'fr' }));
        await repo.persist(new ModelDownloadTask({ capability: 'vad', language: 'fr' }));

        expect((await repo.findByCapability('asr')).length).toBe(1);
        await orm.close(true);
    });

    test('findByCapabilityAndLanguage narrows on both fields', async () => {
        const orm = await createTestOrm([ModelDownloadTask]);
        const repo = orm.em.getRepository(ModelDownloadTask);
        await repo.persist(new ModelDownloadTask({ capability: 'asr', language: 'fr' }));
        await repo.persist(new ModelDownloadTask({ capability: 'asr', language: 'en' }));

        const results = await repo.findByCapabilityAndLanguage('asr', 'en');
        expect(results.length).toBe(1);
        expect(results[0]?.getLanguage()).toBe('en');
        await orm.close(true);
    });

    test('findOldestPending returns the earliest pending item, then the next once the first completes', async () => {
        const orm = await createTestOrm([ModelDownloadTask]);
        const repo = orm.em.getRepository(ModelDownloadTask);
        const older = new ModelDownloadTask({ capability: 'asr', createdAt: dayjs.utc('2026-01-01T00:00:00Z') });
        const newer = new ModelDownloadTask({ capability: 'asr', createdAt: dayjs.utc('2026-02-01T00:00:00Z') });
        await repo.persist(older);
        await repo.persist(newer);

        expect((await repo.findOldestPending())?.getUuid()).toBe(older.uuid);

        const managed = await repo.findOne(older.uuid);
        managed!.status = ModelDownloadTaskStatus.Completed;
        await repo.persist(managed!);

        const nextOldest = await repo.findOldestPending();
        expect(nextOldest?.getUuid()).toBe(newer.uuid);
        await orm.close(true);
    });

    test('findOldestPending returns null when nothing is pending', async () => {
        const orm = await createTestOrm([ModelDownloadTask]);
        const repo = orm.em.getRepository(ModelDownloadTask);
        await repo.persist(ModelDownloadTask.createCompleted('asr'));

        expect(await repo.findOldestPending()).toBeNull();
        await orm.close(true);
    });

    test('findProcessable includes failed items with retries left only', async () => {
        const orm = await createTestOrm([ModelDownloadTask]);
        const repo = orm.em.getRepository(ModelDownloadTask);
        const failedRetryLeft = new ModelDownloadTask({ capability: 'asr', status: ModelDownloadTaskStatus.Failed, nbRetries: 1, maxRetries: 3 });
        const failedExhausted = new ModelDownloadTask({ capability: 'asr', status: ModelDownloadTaskStatus.Failed, nbRetries: 3, maxRetries: 3 });
        const done = new ModelDownloadTask({ capability: 'asr', status: ModelDownloadTaskStatus.Completed });
        await repo.persist(failedRetryLeft);
        await repo.persist(failedExhausted);
        await repo.persist(done);

        const uuids = (await repo.findProcessable()).map((item) => item.getUuid());
        expect(uuids).toContain(failedRetryLeft.uuid);
        expect(uuids).not.toContain(failedExhausted.uuid);
        expect(uuids).not.toContain(done.uuid);
        await orm.close(true);
    });
});
