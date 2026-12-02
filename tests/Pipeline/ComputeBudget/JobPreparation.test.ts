/**
 * JobPreparation tests: a granted job reserves EVERY capability its step
 * declares (the vad and the speaker_id models travel together in one
 * ReservedModels) and a memory shortage waits on the retry delay instead of
 * failing the job.
 */

import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import { SystemClock } from '@/Pipeline/SystemClock';
import { JobPreparation } from '@/Pipeline/ComputeBudget/JobPreparation';
import { StepNeeds } from '@/Pipeline/ComputeBudget/Data/StepNeeds';
import type { DeviceState } from '@/Pipeline/DeviceState/DeviceState';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { ModelLoader } from '@/Pipeline/ModelLoading/ModelLoader';
import { ReservedModels } from '@/Pipeline/ModelLoading/ReservedModels';

const memoryUnknownState = (): DeviceState => ({ memory: null }) as unknown as DeviceState;

describe('JobPreparation', () => {
    it('reserves every capability of the job demand, not only the first one', async () => {
        const reserve = jest.fn((capabilities: readonly string[]): ReservedModels =>
            ReservedModels.create(new Map(capabilities.map((capability) => [capability, { capability }]))),
        );
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve,
        } as unknown as ModelCache;
        const preparation = new JobPreparation(models, async () => false, Container.get(SystemClock), 5);
        const needs = new StepNeeds({
            capabilities: ['vad', 'speaker_id'],
            estimatedRamBytes: 160_000_000,
            canUseAccelerator: false,
        });

        const answer = await preparation.prepare(needs, memoryUnknownState());

        expect(answer.isGranted()).toBe(true);
        expect(reserve).toHaveBeenCalledWith(['vad', 'speaker_id']);
        expect(answer.getModels().get<{ capability: string }>('speaker_id').capability).toBe('speaker_id');
    });

    it('waits on the retry delay when a capability cannot load for lack of memory', async () => {
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {
                throw new InsufficientMemoryException('the vad model needs more RAM than the device offers');
            }),
            reserve: jest.fn(),
            releaseReservations: jest.fn(),
        } as unknown as ModelCache;
        const preparation = new JobPreparation(models, async () => false, Container.get(SystemClock), 1);
        const needs = new StepNeeds({ capabilities: ['vad'], estimatedRamBytes: 64_000_000, canUseAccelerator: false });

        const answer = await preparation.prepare(needs, memoryUnknownState());

        expect(answer.isWaiting()).toBe(true);
        expect(models.reserve).not.toHaveBeenCalled();
    });

    it('frees the models the next demand does not list before loading its own', async () => {
        const freeExcept = jest.fn(async (): Promise<void> => {});
        const load = jest.fn(async (): Promise<void> => {});
        const models = {
            freeExcept,
            load,
            reserve: jest.fn((): ReservedModels => ReservedModels.create(new Map())),
        } as unknown as ModelCache;
        const preparation = new JobPreparation(models, async () => false, Container.get(SystemClock), 5);

        await preparation.prepare(
            new StepNeeds({ capabilities: ['vad', 'speaker_id'], estimatedRamBytes: 160_000_000, canUseAccelerator: false }),
            memoryUnknownState(),
        );

        expect(freeExcept).toHaveBeenCalledWith(['vad', 'speaker_id']);
        expect(freeExcept.mock.invocationCallOrder[0]).toBeLessThan(load.mock.invocationCallOrder[0]);
    });

    it('the diarization grant frees the asr model and the next asr grant reloads it', async () => {
        const loader = {
            nbLoads: new Map<string, number>(),
            nbUnloads: new Map<string, number>(),
            async load(capability: string): Promise<unknown> {
                this.nbLoads.set(capability, (this.nbLoads.get(capability) ?? 0) + 1);

                return { capability };
            },
            async unload(capability: string): Promise<void> {
                this.nbUnloads.set(capability, (this.nbUnloads.get(capability) ?? 0) + 1);
            },
        };
        const preparation = new JobPreparation(
            new ModelCache(loader as unknown as ModelLoader),
            async () => false,
            Container.get(SystemClock),
            5,
        );
        const needsOf = (capabilities: readonly string[]): StepNeeds =>
            new StepNeeds({ capabilities, estimatedRamBytes: 1_600_000_000, canUseAccelerator: false });

        await preparation.prepare(needsOf(['asr']), memoryUnknownState());
        preparation.releaseReservations();
        await preparation.prepare(needsOf(['vad', 'speaker_id']), memoryUnknownState());
        preparation.releaseReservations();
        await preparation.prepare(needsOf(['asr']), memoryUnknownState());
        preparation.releaseReservations();

        expect(loader.nbUnloads.get('asr')).toBe(1);
        expect(loader.nbLoads.get('asr')).toBe(2);
    });

    it('releaseModels frees every unreserved model for the idle pass', async () => {
        const freeUnreserved = jest.fn(async (): Promise<void> => {});
        const models = { freeUnreserved, load: jest.fn(), reserve: jest.fn() } as unknown as ModelCache;
        const preparation = new JobPreparation(models, async () => false, Container.get(SystemClock), 5);

        await preparation.releaseModels();

        expect(freeUnreserved).toHaveBeenCalledTimes(1);
    });
});
