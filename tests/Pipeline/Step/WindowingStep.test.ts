/**
 * WindowingStep tests: windows are emitted incrementally from the speech runs,
 * never rewritten, and the step completes when every run has a window.
 */

import { ENTITY_CLASSES } from '@/Entity';
import { AsrWindow } from '@/Entity/AsrWindow';
import { CursorUnit } from '@/Entity/CursorUnit';
import { Encounter } from '@/Entity/Encounter';
import { ExecutionMode } from '@/Entity/ExecutionMode';
import { StepKey } from '@/Entity/StepKey';
import { QueueItem } from '@/Entity/QueueItem';
import { SpokenPhrase } from '@/Entity/SpokenPhrase';
import { Therapist } from '@/Entity/Therapist';
import type { AppLogger } from '@/Core/AppLogger';
import type { SpokenPhraseRepository } from '@/Repository/SpokenPhraseRepository';
import type { AsrWindowRepository } from '@/Repository/AsrWindowRepository';
import type { MikroORM } from '@mikro-orm/sql';
import { WindowingStep } from '@/Pipeline/Step/WindowingStep';
import { ThrottleStopToken } from '@/Pipeline/ComputeBudget/ThrottleStopToken';
import { createTestOrm } from '../../helpers/mikroOrm';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

describe('WindowingStep', () => {
    let orm: InstanceType<typeof MikroORM>;
    let encounter: Encounter;
    let item: QueueItem;
    let spokenPhraseRepository: SpokenPhraseRepository;
    let asrWindowRepository: AsrWindowRepository;
    let step: WindowingStep;

    beforeEach(async () => {
        orm = await createTestOrm(ENTITY_CLASSES);
        const em = orm.em;
        const therapist = new Therapist({});
        await em.persist(therapist);
        encounter = new Encounter({ encryptedAudioPaths: ['/audio/session.dat'], therapistId: therapist.uuid });
        await em.persist(encounter);
        item = QueueItem.createForStep(encounter.getUuid(), '/audio/session.dat', StepKey.Windowing, CursorUnit.WindowIndex, ExecutionMode.Background);
        await em.persist(item);
        await em.flush();

        spokenPhraseRepository = em.getRepository(SpokenPhrase) as unknown as SpokenPhraseRepository;
        asrWindowRepository = em.getRepository(AsrWindow) as unknown as AsrWindowRepository;
        step = new WindowingStep(spokenPhraseRepository, asrWindowRepository, makeLogger());
    });

    afterEach(async () => {
        await orm.close(true);
    });

    const addRun = async (startMs: number, endMs: number): Promise<void> => {
        await spokenPhraseRepository.persist(SpokenPhrase.create(encounter.getUuid(), startMs, endMs, 'vad-test'));
    };

    const windowBounds = async (): Promise<Array<[number, number, number]>> => {
        const windows = await asrWindowRepository.findByEncounter(encounter.getUuid());

        return windows.map((window) => [window.getWindowIndex(), window.getStartMs(), window.getEndMs()]);
    };

    it('emits one window per speech run and reports no ready unit once covered', async () => {
        await addRun(0, 5000);
        await addRun(6000, 11000);

        await expect(step.isUnitReady(encounter.getUuid(), 0)).resolves.toBe(true);
        const outcome = await step.run(encounter, item, 0, new ThrottleStopToken());

        expect(outcome.newOffset).toBe(2);
        expect(outcome.isStepComplete).toBe(true);
        expect(item.getProcessingOffset()).toBe(2);
        expect(await windowBounds()).toEqual([
            [0, 0, 5000],
            [1, 6000, 11000],
        ]);
        await expect(step.isUnitReady(encounter.getUuid(), 2)).resolves.toBe(false);
    });

    it('emits only the new runs on resume and never rewrites emitted windows', async () => {
        await addRun(0, 5000);
        await step.run(encounter, item, 0, new ThrottleStopToken());
        const firstPass = await asrWindowRepository.findByEncounter(encounter.getUuid());

        await addRun(6000, 11000);
        await expect(step.isUnitReady(encounter.getUuid(), 1)).resolves.toBe(true);
        const outcome = await step.run(encounter, item, 1, new ThrottleStopToken());

        expect(outcome.newOffset).toBe(2);
        const secondPass = await asrWindowRepository.findByEncounter(encounter.getUuid());
        expect(secondPass).toHaveLength(2);
        expect(secondPass[0].getUuid()).toBe(firstPass[0]?.getUuid());
        expect(secondPass[1].getUuid()).not.toBe(firstPass[0]?.getUuid());
        expect(await windowBounds()).toEqual([
            [0, 0, 5000],
            [1, 6000, 11000],
        ]);
    });
});
