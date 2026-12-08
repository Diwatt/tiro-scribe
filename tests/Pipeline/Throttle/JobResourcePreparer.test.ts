/**
 * JobResourcePreparer tests: a granted job reserves EVERY capability its step
 * declares (the vad and the speaker_id models travel together in one
 * ReservedModels), the reservation follows the load before the compute-target
 * probe, a failing probe releases it, and a memory shortage waits on the
 * retry delay instead of failing the job.
 */

import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import { SystemClock } from '@/Pipeline/SystemClock';
import { JobResourcePreparer } from '@/Pipeline/Throttle/JobResourcePreparer';
import { StepRequirements } from '@/Pipeline/Throttle/Value/StepRequirements';
import { WaitReason } from '@/Pipeline/Throttle/Value/JobAdmission';
import type { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { ModelLoader } from '@/Pipeline/ModelLoading/ModelLoader';
import { ReservedModels } from '@/Pipeline/ModelLoading/Value/ReservedModels';
import { AdmissionAssertion } from './AdmissionAssertion';

const memoryUnknownState = (): DeviceState => ({ memory: null }) as unknown as DeviceState;

describe('JobResourcePreparer', () => {
    it('reserves every capability of the job demand under the worker owner, not only the first one', async () => {
        const reserve = jest.fn((_owner: string, capabilities: readonly string[]): ReservedModels =>
            ReservedModels.create(new Map(capabilities.map((capability) => [capability, { capability }]))),
        );
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve,
        } as unknown as ModelCache;
        const preparer = new JobResourcePreparer(models, async () => false, Container.get(SystemClock));
        const requirements = new StepRequirements({
            capabilities: ['vad', 'speaker_id'],
            estimatedRamBytes: 160_000_000,
            canUseAccelerator: false,
        });

        const answer = await preparer.prepare(requirements, memoryUnknownState());

        AdmissionAssertion.assertGranted(answer);
        expect(reserve).toHaveBeenCalledWith(JobResourcePreparer.RESERVATION_OWNER, ['vad', 'speaker_id']);
        expect(AdmissionAssertion.assertGranted(answer).models.get<{ capability: string }>('speaker_id').capability).toBe('speaker_id');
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
        const preparer = new JobResourcePreparer(models, async () => false, Container.get(SystemClock));
        const requirements = new StepRequirements({ capabilities: ['vad'], estimatedRamBytes: 64_000_000, canUseAccelerator: false });

        const answer = await preparer.prepare(requirements, memoryUnknownState());

        AdmissionAssertion.assertWaiting(answer);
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
        const preparer = new JobResourcePreparer(models, async () => false, Container.get(SystemClock));

        await preparer.prepare(
            new StepRequirements({ capabilities: ['vad', 'speaker_id'], estimatedRamBytes: 160_000_000, canUseAccelerator: false }),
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
        const preparer = new JobResourcePreparer(
            new ModelCache(loader as unknown as ModelLoader),
            async () => false,
            Container.get(SystemClock),
        );
        const requirementsOf = (capabilities: readonly string[]): StepRequirements =>
            new StepRequirements({ capabilities, estimatedRamBytes: 1_600_000_000, canUseAccelerator: false });

        await preparer.prepare(requirementsOf(['asr']), memoryUnknownState());
        preparer.releaseReservations();
        await preparer.prepare(requirementsOf(['vad', 'speaker_id']), memoryUnknownState());
        preparer.releaseReservations();
        await preparer.prepare(requirementsOf(['asr']), memoryUnknownState());
        preparer.releaseReservations();

        expect(loader.nbUnloads.get('asr')).toBe(1);
        expect(loader.nbLoads.get('asr')).toBe(2);
    });

    it('releaseModels frees every unreserved model for the idle pass', async () => {
        const freeUnreserved = jest.fn(async (): Promise<void> => {});
        const models = { freeUnreserved, load: jest.fn(), reserve: jest.fn() } as unknown as ModelCache;
        const preparer = new JobResourcePreparer(models, async () => false, Container.get(SystemClock));

        await preparer.releaseModels();

        expect(freeUnreserved).toHaveBeenCalledTimes(1);
    });

    it('reserves right after the load, before the compute-target probe runs', async () => {
        const reserve = jest.fn((): ReservedModels => ReservedModels.create(new Map([['asr', { capability: 'asr' }]])));
        const probe = jest.fn(async (): Promise<boolean> => false);
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve,
        } as unknown as ModelCache;
        const preparer = new JobResourcePreparer(models, probe, Container.get(SystemClock));
        const requirements = new StepRequirements({ capabilities: ['asr'], estimatedRamBytes: 0, canUseAccelerator: true });

        const answer = await preparer.prepare(requirements, memoryUnknownState());

        AdmissionAssertion.assertGranted(answer);
        expect(reserve.mock.invocationCallOrder[0]).toBeLessThan(probe.mock.invocationCallOrder[0]);
    });

    it('releases the reservation when the compute-target probe fails, and propagates the error', async () => {
        const releaseReservations = jest.fn();
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve: jest.fn((): ReservedModels => ReservedModels.create(new Map())),
            releaseReservations,
        } as unknown as ModelCache;
        const preparer = new JobResourcePreparer(
            models,
            async () => {
                throw new Error('the accelerator probe crashed');
            },
            Container.get(SystemClock),
        );
        const requirements = new StepRequirements({ capabilities: ['asr'], estimatedRamBytes: 0, canUseAccelerator: true });

        await expect(preparer.prepare(requirements, memoryUnknownState())).rejects.toThrow('the accelerator probe crashed');

        expect(releaseReservations).toHaveBeenCalledTimes(1);
        expect(releaseReservations).toHaveBeenCalledWith(JobResourcePreparer.RESERVATION_OWNER);
    });

    it('a memory wait carries the retry delay as its single wait plan', async () => {
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {
                throw new InsufficientMemoryException('the vad model needs more RAM than the device offers');
            }),
            reserve: jest.fn(),
        } as unknown as ModelCache;
        const preparer = new JobResourcePreparer(models, async () => false, Container.get(SystemClock));
        const requirements = new StepRequirements({ capabilities: ['vad'], estimatedRamBytes: 64_000_000, canUseAccelerator: false });

        const answer = await preparer.prepare(requirements, memoryUnknownState());

        AdmissionAssertion.assertWaiting(answer);
        expect(AdmissionAssertion.assertWaiting(answer).plan.reason).toBe(WaitReason.MemoryInsufficient);
        expect(AdmissionAssertion.assertWaiting(answer).plan.plannedMs).toBe(JobResourcePreparer.MEMORY_RETRY_DELAY_MS);
    });
});
