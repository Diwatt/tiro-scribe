/**
 * UnitProvisioner tests: a granted unit reserves EVERY capability its step
 * declares (the vad and the speaker_id models travel together in one
 * ReservedModels) and a memory shortage waits on the retry delay instead of
 * failing the unit.
 */

import { Container } from '@/Core/Container';
import { InsufficientMemoryException } from '@/Exception';
import { SystemClock } from '@/Pipeline/SystemClock';
import { UnitProvisioner } from '@/Pipeline/ComputeBudget/UnitProvisioner';
import { StepNeeds } from '@/Pipeline/ComputeBudget/Data/StepNeeds';
import type { DeviceState } from '@/Pipeline/DeviceState/DeviceState';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import { ReservedModels } from '@/Pipeline/ModelLoading/ReservedModels';

const memoryUnknownState = (): DeviceState => ({ memory: null }) as unknown as DeviceState;

describe('UnitProvisioner', () => {
    it('reserves every capability of the unit demand, not only the first one', async () => {
        const reserve = jest.fn((capabilities: readonly string[]): ReservedModels =>
            ReservedModels.create(new Map(capabilities.map((capability) => [capability, { capability }]))),
        );
        const models = { load: jest.fn(async (): Promise<void> => {}), reserve } as unknown as ModelCache;
        const provisioner = new UnitProvisioner(models, async () => false, Container.get(SystemClock), 5);
        const needs = new StepNeeds({
            capabilities: ['vad', 'speaker_id'],
            estimatedRamBytes: 160_000_000,
            canUseAccelerator: false,
        });

        const answer = await provisioner.provision(needs, memoryUnknownState());

        expect(answer.isGranted()).toBe(true);
        expect(reserve).toHaveBeenCalledWith(['vad', 'speaker_id']);
        expect(answer.getModels().get<{ capability: string }>('speaker_id').capability).toBe('speaker_id');
    });

    it('waits on the retry delay when a capability cannot load for lack of memory', async () => {
        const models = {
            load: jest.fn(async (): Promise<void> => {
                throw new InsufficientMemoryException('the vad model needs more RAM than the device offers');
            }),
            reserve: jest.fn(),
            releaseReservations: jest.fn(),
        } as unknown as ModelCache;
        const provisioner = new UnitProvisioner(models, async () => false, Container.get(SystemClock), 1);
        const needs = new StepNeeds({ capabilities: ['vad'], estimatedRamBytes: 64_000_000, canUseAccelerator: false });

        const answer = await provisioner.provision(needs, memoryUnknownState());

        expect(answer.isWaiting()).toBe(true);
        expect(models.reserve).not.toHaveBeenCalled();
    });
});
