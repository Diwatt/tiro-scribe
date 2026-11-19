/**
 * StepQueue tests: one pending background item per registered step, the
 * cursor unit each runner declares, a second pass that neither duplicates nor
 * overwrites live state, a startup backfill that gives existing encounters
 * their missing items, and the invalidation reset (step + declared
 * descendants, nothing else).
 */

import { ENTITY_CLASSES } from '@/Entity';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import { StepQueue } from '@/Pipeline/StepQueue';
import { StepGraph } from '@/Pipeline/StepGraph';
import { ProcessingProfile } from '@/Pipeline/ProcessingProfile';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../helpers/mikroOrm';
import { FakeStep } from './Step/StepTestHarness';

describe('StepQueue', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;

    const makeQueue = (steps: readonly FakeStep[], profile: ProcessingProfile = ProcessingProfile.default()): StepQueue =>
        new StepQueue(new StepGraph(steps), queueItemRepository, encounterRepository, profile);

    const scheduledSteps = (): FakeStep[] => [
        new FakeStep(StepKey.Vad, [], CursorUnit.Ms),
        new FakeStep(StepKey.Windowing, [StepKey.Vad], CursorUnit.WindowIndex),
        new FakeStep(StepKey.Asr, [StepKey.Windowing], CursorUnit.WindowIndex),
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

    it('creates one pending background item per registered step with the cursor unit the runner declares', async () => {
        await makeQueue(scheduledSteps()).ensureQueueForEncounter(encounter);

        const vad = await itemOf(StepKey.Vad);
        const plan = await itemOf(StepKey.Windowing);
        const asr = await itemOf(StepKey.Asr);
        expect(await queueItemRepository.find({ encounterId: encounter.getUuid() })).toHaveLength(3);

        expect(vad.getCursorUnit()).toBe(CursorUnit.Ms);
        expect(plan.getCursorUnit()).toBe(CursorUnit.WindowIndex);
        expect(asr.getCursorUnit()).toBe(CursorUnit.WindowIndex);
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
        const plan = await itemOf(StepKey.Windowing);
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

    describe('invalidateStep', () => {
        const fourStepQueue = (): FakeStep[] => {
            const vad = new FakeStep(StepKey.Vad, [], CursorUnit.Ms);
            const plan = new FakeStep(StepKey.Windowing, [StepKey.Vad], CursorUnit.WindowIndex);
            const asr = new FakeStep(StepKey.Asr, [StepKey.Windowing], CursorUnit.WindowIndex);
            const prosody = new FakeStep(StepKey.Prosody, [], CursorUnit.Ms);

            return [vad, plan, asr, prosody];
        };

        const rewind = async (items: readonly QueueItem[]): Promise<void> => {
            for (const [index, item] of items.entries()) {
                item.setStatus(index % 2 === 0 ? QueueItemStatus.Completed : QueueItemStatus.Running);
                item.setProcessingOffset(index + 1);
                item.setNbRetries(index);
                item.setErrorMessage(index % 2 === 0 ? '' : 'stale failure');
                item.setModelVersion('fake@0');
            }
            await orm.em.flush();
        };

        it('resets the changed step and every declared descendant, and nothing else', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            const queue = makeQueue(steps);
            await queue.ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Windowing);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await queue.invalidateStep(encounter.getUuid(), StepKey.Vad);

            // the whole vad branch is cleared and rewound, in declared order
            for (const runner of [vad, plan, asr]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            expect(prosody.nbClearCalls).toBe(0);
            for (const item of [vadItem, planItem, asrItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
                expect(item.getNbRetries()).toBe(0);
                expect(item.getErrorMessage()).toBe('');
                expect(item.getModelVersion()).toBe('');
            }
            // the independent head is untouched
            expect(prosodyItem.getStatus()).toBe(QueueItemStatus.Running);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
            expect(prosodyItem.getNbRetries()).toBe(3);
            expect(prosodyItem.getErrorMessage()).toBe('stale failure');
            expect(prosodyItem.getModelVersion()).toBe('fake@0');
        });

        it('keeps the produced upstream output when invalidating asr', async () => {
            const steps = fourStepQueue();
            const [, , , prosody] = steps;
            const queue = makeQueue(steps);
            await queue.ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Windowing);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await queue.invalidateStep(encounter.getUuid(), StepKey.Asr);

            expect(asrItem.getStatus()).toBe(QueueItemStatus.Pending);
            expect(asrItem.getProcessingOffset()).toBe(0);
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
        });

        it('rewinds the upstream steps that produced nothing when invalidating asr', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            const queue = makeQueue(steps);
            await queue.ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Windowing);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await queue.invalidateStep(encounter.getUuid(), StepKey.Asr);

            // the chain produced nothing: the whole vad branch is rebuilt
            for (const runner of [vad, plan, asr]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            for (const item of [vadItem, planItem, asrItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
            }
            // the independent head is untouched
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
        });
    });
});
