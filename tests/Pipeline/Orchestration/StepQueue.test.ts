/**
 * StepQueue tests: one pending background item per registered step, the
 * cursor job each runner declares, a second pass that neither duplicates nor
 * overwrites live state, and a startup backfill that gives existing
 * encounters their missing items. The invalidation walk lives in
 * StepInvalidator.test.ts.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import { StepQueue } from '@/Pipeline/Orchestration/StepQueue';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { ProcessingProfile } from '@/Pipeline/Orchestration/Value/ProcessingProfile';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { FakeStep } from '../Step/StepTestHarness';

describe('StepQueue', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;

    const makeQueue = (steps: readonly FakeStep[], profile: ProcessingProfile = ProcessingProfile.default()): StepQueue =>
        new StepQueue(new StepGraph(steps), queueItemRepository, encounterRepository, profile);

    const scheduledSteps = (): FakeStep[] => [
        new FakeStep(StepKey.Vad, [], CursorUnit.Ms),
        new FakeStep(StepKey.Segmenting, [StepKey.Vad], CursorUnit.SegmentIndex),
        new FakeStep(StepKey.Asr, [StepKey.Segmenting], CursorUnit.SegmentIndex),
    ];

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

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

        queueItemRepository = em.getRepository(QueueItem) as unknown as QueueItemRepository;
        encounterRepository = em.getRepository(Encounter) as unknown as EncounterRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    it('creates one pending background item per registered step with the cursor job the runner declares', async () => {
        await makeQueue(scheduledSteps()).ensureQueueForEncounter(encounter);

        const vad = await itemOf(StepKey.Vad);
        const plan = await itemOf(StepKey.Segmenting);
        const asr = await itemOf(StepKey.Asr);
        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(3);

        expect(vad.getCursorUnit()).toBe(CursorUnit.Ms);
        expect(plan.getCursorUnit()).toBe(CursorUnit.SegmentIndex);
        expect(asr.getCursorUnit()).toBe(CursorUnit.SegmentIndex);
        for (const item of [vad, plan, asr]) {
            expect(item.getStatus()).toBe(QueueItemStatus.Pending);
            expect(item.getExecutionMode()).toBe(ExecutionMode.Background);
            expect(item.getEncryptedAudioPath()).toBe('/audio/session.dat');
            expect(item.getProcessingOffset()).toBe(0);
            expect(item.getNbRetries()).toBe(0);
        }
    });

    it('writes OnCharge on every item under the low-end-phone profile', async () => {
        await makeQueue(scheduledSteps(), ProcessingProfile.lowEndPhone()).ensureQueueForEncounter(encounter);

        const vad = await itemOf(StepKey.Vad);
        const plan = await itemOf(StepKey.Segmenting);
        const asr = await itemOf(StepKey.Asr);

        expect(vad.getExecutionMode()).toBe(ExecutionMode.OnCharge);
        expect(plan.getExecutionMode()).toBe(ExecutionMode.OnCharge);
        expect(asr.getExecutionMode()).toBe(ExecutionMode.OnCharge);
    });

    it('is idempotent: a second pass neither duplicates nor overwrites live state', async () => {
        const queue = makeQueue(scheduledSteps());
        await queue.ensureQueueForEncounter(encounter);
        const vad = await itemOf(StepKey.Vad);
        vad.setStatus(QueueItemStatus.Completed);
        vad.setProcessingOffset(4321);
        await orm.em.flush();

        await queue.ensureQueueForEncounter(encounter);

        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(3);
        const vadAfter = await itemOf(StepKey.Vad);
        expect(vadAfter.getStatus()).toBe(QueueItemStatus.Completed);
        expect(vadAfter.getProcessingOffset()).toBe(4321);
        const asrAfter = await itemOf(StepKey.Asr);
        expect(asrAfter.getStatus()).toBe(QueueItemStatus.Pending);
        expect(asrAfter.getProcessingOffset()).toBe(0);
    });

    it('backfills existing encounters at startup: every registered step gets its missing item', async () => {
        const queue = makeQueue(scheduledSteps());

        await queue.ensureQueueForEveryEncounter();

        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(3);

        await queue.ensureQueueForEveryEncounter();

        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(3);
        const encounters = await encounterRepository.listAll();
        expect(encounters).toHaveLength(1);
    });
});
