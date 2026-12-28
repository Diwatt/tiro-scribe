/**
 * StepInvalidator tests: the invalidation walk (the changed step + declared
 * descendants, nothing else) and the startup invalidation - a shipped model
 * version older than its step's current one replays, a legacy stamp never
 * auto-invalidates, and a second pass invalidates nothing.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { CursorUnit } from '@/Entity/Value/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { StepKey } from '@/Entity/Value/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { QueueItemStatus } from '@/Entity/Value/QueueItemStatus';
import { Therapist } from '@/Entity/Therapist';
import { StepInvalidator } from '@/Pipeline/Orchestration/StepInvalidator';
import { StepGraph } from '@/Pipeline/Orchestration/StepGraph';
import { ProcessingProfile } from '@/Pipeline/Orchestration/Value/ProcessingProfile';
import { StepQueue } from '@/Pipeline/Orchestration/StepQueue';
import type { EncounterRepository } from '@/Repository/EncounterRepository';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { TherapistRepository } from '@/Repository/TherapistRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { createTestOrm } from '../../helpers/mikroOrm';
import { FakeStep } from '../Step/StepTestHarness';

describe('StepInvalidator', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let queueItemRepository: QueueItemRepository;
    let encounterRepository: EncounterRepository;
    let therapistRepository: TherapistRepository;

    const makeInvalidator = (steps: readonly FakeStep[]): StepInvalidator =>
        new StepInvalidator(new StepGraph(steps), queueItemRepository);

    const makeQueue = (steps: readonly FakeStep[]): StepQueue =>
        new StepQueue(new StepGraph(steps), queueItemRepository, encounterRepository, therapistRepository, ProcessingProfile.default());

    const fourStepQueue = (): FakeStep[] => [
        new FakeStep(StepKey.Vad, [], CursorUnit.Ms),
        new FakeStep(StepKey.Segmenting, [StepKey.Vad], CursorUnit.SegmentIndex),
        new FakeStep(StepKey.Asr, [StepKey.Segmenting], CursorUnit.SegmentIndex),
        new FakeStep(StepKey.Prosody, [], CursorUnit.Ms),
    ];

    const itemOf = async (step: StepKey): Promise<QueueItem> => {
        const item = await queueItemRepository.findByEncounterAndStep(encounter.getUuid(), step);
        if (item == null) {
            throw new Error(`missing queue item for step ${step}`);
        }

        return item;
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
        therapistRepository = em.getRepository(Therapist) as unknown as TherapistRepository;
    });

    afterEach(async () => {
        await orm.close(true);
    });

    describe('invalidateStep', () => {
        it('resets the changed step and every declared descendant, and nothing else', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Segmenting);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await makeInvalidator(steps).invalidateStep(encounter.getUuid(), StepKey.Vad);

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
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Segmenting);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await makeInvalidator(steps).invalidateStep(encounter.getUuid(), StepKey.Asr);

            expect(asrItem.getStatus()).toBe(QueueItemStatus.Pending);
            expect(asrItem.getProcessingOffset()).toBe(0);
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getProcessingOffset()).toBe(4);
        });

        it('rewinds the upstream steps that produced nothing when invalidating asr', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Segmenting);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await makeInvalidator(steps).invalidateStep(encounter.getUuid(), StepKey.Asr);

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

    describe('invalidateOutdatedSteps', () => {
        it('replays a step and its descendants whose shipped model version changed', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            // the pipeline shipped vad@fake@0, the step now carries fake@1
            vad.supersededVersions = ['fake@0'];
            const invalidator = makeInvalidator(steps);
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Segmenting);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            await rewind([vadItem, planItem, asrItem, prosodyItem]);

            await invalidator.invalidateOutdatedSteps();

            // the vad branch replays, the independent head keeps its output
            for (const runner of [vad, plan, asr]) {
                expect(runner.nbClearCalls).toBe(1);
            }
            for (const item of [vadItem, planItem, asrItem]) {
                expect(item.getStatus()).toBe(QueueItemStatus.Pending);
                expect(item.getProcessingOffset()).toBe(0);
                expect(item.getModelVersion()).toBe('');
            }
            expect(prosody.nbClearCalls).toBe(0);
            expect(prosodyItem.getModelVersion()).toBe('fake@0');
        });

        it('never auto-invalidates a legacy stamp (pre-pipeline transcript)', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr, prosody] = steps;
            // vad@fake@0 was shipped by the pipeline, the items carry a legacy stamp
            vad.supersededVersions = ['fake@0'];
            const invalidator = makeInvalidator(steps);
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            const vadItem = await itemOf(StepKey.Vad);
            const planItem = await itemOf(StepKey.Segmenting);
            const asrItem = await itemOf(StepKey.Asr);
            const prosodyItem = await itemOf(StepKey.Prosody);
            for (const item of [vadItem, planItem, asrItem, prosodyItem]) {
                item.setStatus(QueueItemStatus.Completed);
                item.setProcessingOffset(2);
                item.setModelVersion('unknown@unknown');
            }
            await orm.em.flush();

            await invalidator.invalidateOutdatedSteps();

            // the first boot never re-transcribes the old sessions
            for (const runner of [vad, plan, asr, prosody]) {
                expect(runner.nbClearCalls).toBe(0);
            }
            expect(vadItem.getModelVersion()).toBe('unknown@unknown');
            expect(vadItem.getProcessingOffset()).toBe(2);
        });

        it('invalidates nothing on a second pass', async () => {
            const steps = fourStepQueue();
            const [vad, plan, asr] = steps;
            vad.supersededVersions = ['fake@0'];
            const invalidator = makeInvalidator(steps);
            await makeQueue(steps).ensureQueueForEncounter(encounter);
            await rewind([
                await itemOf(StepKey.Vad),
                await itemOf(StepKey.Segmenting),
                await itemOf(StepKey.Asr),
                await itemOf(StepKey.Prosody),
            ]);

            await invalidator.invalidateOutdatedSteps();
            const nbClearsAfterFirstPass = [vad.nbClearCalls, plan.nbClearCalls, asr.nbClearCalls];

            await invalidator.invalidateOutdatedSteps();

            // the invalidated items carry no version: the next pass skips them
            expect(vad.nbClearCalls).toBe(nbClearsAfterFirstPass[0]);
            expect(plan.nbClearCalls).toBe(nbClearsAfterFirstPass[1]);
            expect(asr.nbClearCalls).toBe(nbClearsAfterFirstPass[2]);
        });
    });
});
