/**
 * Reserver tests: a granted job reserves EVERY capability its step
 * declares (the vad and the speaker_id models travel together in one
 * ReservedModelCollection), the reservation follows the load before the compute-target
 * probe, a failing probe releases it, and a memory shortage answers a
 * Shortage instead of failing the job.
 */

import { InsufficientMemoryException, ModelUnavailableException } from '@/Exception';
import type { DeviceState } from '@/Pipeline/DeviceState/Value/DeviceState';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { ModelLoader } from '@/Pipeline/ModelLoading/ModelLoader';
import { ReservedModelCollection } from '@/Pipeline/ModelLoading/Value/ReservedModelCollection';
import { WaitReason } from '@/Pipeline/Throttle/Postponement/Value/WaitReason';
import { Reserver } from '@/Pipeline/Throttle/Resource/Reserver';
import { Reservation } from '@/Pipeline/Throttle/Resource/Value/Reservation';
import type { ReservationAttempt } from '@/Pipeline/Throttle/Resource/Value/ReservationAttempt';
import { Shortage } from '@/Pipeline/Throttle/Resource/Value/Shortage';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';
import { ComputeTarget, ExecutionBackend } from '@/Pipeline/Throttle/Value/ComputeTarget';
import { Verdict } from '@/Pipeline/Throttle/Value/Verdict';

const memoryUnknownState = (): DeviceState => ({ memory: null }) as unknown as DeviceState;

const reservationOf = (attempt: ReservationAttempt): Reservation => {
    expect(attempt.verdict).toBe(Verdict.Granted);

    return attempt as Reservation;
};

const shortageOf = (attempt: ReservationAttempt): Shortage => {
    expect(attempt.verdict).toBe(Verdict.Waiting);

    return attempt as Shortage;
};

describe('Reserver', () => {
    it('reserves every capability of the job demand under the worker owner, not only the first one', async () => {
        const reserve = jest.fn((_owner: string, capabilities: readonly string[]): ReservedModelCollection =>
            ReservedModelCollection.create(new Map(capabilities.map((capability) => [capability, { capability }]))),
        );
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve,
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);
        const requirements = new StepDemand({
            capabilities: ['vad', 'speaker_id'],
            estimatedRamBytes: 160_000_000,
            canUseAccelerator: false,
        });

        const answer = reservationOf(await reserver.reserve(requirements, memoryUnknownState()));

        expect(reserve).toHaveBeenCalledWith(Reserver.RESERVATION_OWNER, ['vad', 'speaker_id']);
        expect(answer.models.get<{ capability: string }>('speaker_id').capability).toBe('speaker_id');
    });

    it('answers a memory shortage when a capability cannot load for lack of memory', async () => {
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {
                throw new InsufficientMemoryException('the vad model needs more RAM than the device offers');
            }),
            reserve: jest.fn(),
            releaseReservations: jest.fn(),
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);
        const requirements = new StepDemand({ capabilities: ['vad'], estimatedRamBytes: 64_000_000, canUseAccelerator: false });

        const shortage = shortageOf(await reserver.reserve(requirements, memoryUnknownState()));

        expect(shortage.reason).toBe(WaitReason.MemoryInsufficient);
        expect(models.reserve).not.toHaveBeenCalled();
    });

    it('answers a model shortage when a capability is reported unavailable', async () => {
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {
                throw new ModelUnavailableException('the model is not wired');
            }),
            reserve: jest.fn(),
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);
        const requirements = new StepDemand({ capabilities: ['asr'], estimatedRamBytes: 0, canUseAccelerator: false });

        const shortage = shortageOf(await reserver.reserve(requirements, memoryUnknownState()));

        expect(shortage.reason).toBe(WaitReason.ModelUnavailable);
        expect(models.reserve).not.toHaveBeenCalled();
    });

    it('propagates any other load failure', async () => {
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {
                throw new Error('the model store is unreadable');
            }),
            reserve: jest.fn(),
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);
        const requirements = new StepDemand({ capabilities: ['asr'], estimatedRamBytes: 0, canUseAccelerator: false });

        await expect(reserver.reserve(requirements, memoryUnknownState())).rejects.toThrow('the model store is unreadable');
    });

    it('frees the models the next demand does not list before loading its own', async () => {
        const freeExcept = jest.fn(async (): Promise<void> => {});
        const load = jest.fn(async (): Promise<void> => {});
        const models = {
            freeExcept,
            load,
            reserve: jest.fn((): ReservedModelCollection => ReservedModelCollection.create(new Map())),
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);

        await reserver.reserve(
            new StepDemand({ capabilities: ['vad', 'speaker_id'], estimatedRamBytes: 160_000_000, canUseAccelerator: false }),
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
        const reserver = new Reserver(new ModelCache(loader as unknown as ModelLoader), async () => false);
        const requirementsOf = (capabilities: readonly string[]): StepDemand =>
            new StepDemand({ capabilities, estimatedRamBytes: 1_600_000_000, canUseAccelerator: false });

        await reserver.reserve(requirementsOf(['asr']), memoryUnknownState());
        reserver.release();
        await reserver.reserve(requirementsOf(['vad', 'speaker_id']), memoryUnknownState());
        reserver.release();
        await reserver.reserve(requirementsOf(['asr']), memoryUnknownState());
        reserver.release();

        expect(loader.nbUnloads.get('asr')).toBe(1);
        expect(loader.nbLoads.get('asr')).toBe(2);
    });

    it('releaseModels frees every unreserved model for the idle pass', async () => {
        const freeUnreserved = jest.fn(async (): Promise<void> => {});
        const models = { freeUnreserved, load: jest.fn(), reserve: jest.fn() } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);

        await reserver.releaseModels();

        expect(freeUnreserved).toHaveBeenCalledTimes(1);
    });

    it('reserves right after the load, before the compute-target probe runs', async () => {
        const reserve = jest.fn((): ReservedModelCollection => ReservedModelCollection.create(new Map([['asr', { capability: 'asr' }]])));
        const probe = jest.fn(async (): Promise<boolean> => false);
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve,
        } as unknown as ModelCache;
        const reserver = new Reserver(models, probe);
        const requirements = new StepDemand({ capabilities: ['asr'], estimatedRamBytes: 0, canUseAccelerator: true });

        reservationOf(await reserver.reserve(requirements, memoryUnknownState()));

        expect(reserve.mock.invocationCallOrder[0]).toBeLessThan(probe.mock.invocationCallOrder[0]);
    });

    it('releases the reservation when the compute-target probe fails, and propagates the error', async () => {
        const releaseReservations = jest.fn();
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve: jest.fn((): ReservedModelCollection => ReservedModelCollection.create(new Map())),
            releaseReservations,
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => {
            throw new Error('the accelerator probe crashed');
        });
        const requirements = new StepDemand({ capabilities: ['asr'], estimatedRamBytes: 0, canUseAccelerator: true });

        await expect(reserver.reserve(requirements, memoryUnknownState())).rejects.toThrow('the accelerator probe crashed');

        expect(releaseReservations).toHaveBeenCalledTimes(1);
        expect(releaseReservations).toHaveBeenCalledWith(Reserver.RESERVATION_OWNER);
    });

    it('unloads the listed capabilities from the cache', async () => {
        const unloadCapabilities = jest.fn(async (): Promise<void> => {});
        const models = { unloadCapabilities } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);

        await reserver.unloadCapabilities(['asr']);

        expect(unloadCapabilities).toHaveBeenCalledWith(['asr']);
    });

    it('takes the accelerator when the step declares it possible and the probe answers available', async () => {
        const reserve = jest.fn((): ReservedModelCollection => ReservedModelCollection.create(new Map()));
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve,
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => true);

        const answer = reservationOf(
            await reserver.reserve(
                new StepDemand({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }),
                memoryUnknownState(),
            ),
        );

        expect(answer.target.backend).toBe(ExecutionBackend.Accelerator);
        expect(answer.target.threads).toBe('default');
    });

    it('falls back on cpu when the accelerator demand has no available accelerator', async () => {
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve: jest.fn((): ReservedModelCollection => ReservedModelCollection.create(new Map())),
        } as unknown as ModelCache;
        const reserver = new Reserver(models, async () => false);

        const answer = reservationOf(
            await reserver.reserve(
                new StepDemand({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: true }),
                memoryUnknownState(),
            ),
        );

        expect(answer.target.backend).toBe(ExecutionBackend.Cpu);
    });

    it('never reaches the accelerator probe when the step does not declare it possible', async () => {
        const probe = jest.fn(async (): Promise<boolean> => true);
        const models = {
            freeExcept: jest.fn(async (): Promise<void> => {}),
            load: jest.fn(async (): Promise<void> => {}),
            reserve: jest.fn((): ReservedModelCollection => ReservedModelCollection.create(new Map())),
        } as unknown as ModelCache;
        const reserver = new Reserver(models, probe);

        const answer = reservationOf(
            await reserver.reserve(
                new StepDemand({ capabilities: [], estimatedRamBytes: 0, canUseAccelerator: false }),
                memoryUnknownState(),
            ),
        );

        expect(answer.target.backend).toBe(ExecutionBackend.Cpu);
        expect(probe).not.toHaveBeenCalled();
    });
});
