/**
 * ModelCache tests over the step capabilities list: a job loads EVERY
 * capability it declares (the speaker attribution holds vad and speaker_id
 * together), already loaded capabilities are never reloaded, the memory gate
 * judges the OS pressure reading (never the step's RAM estimate), and an
 * owner-scoped reservation protects every listed capability from unloading
 * while an unreserved one is unloaded first - one owner's release never
 * lifts another owner's protection.
 */

import { InsufficientMemoryException } from '@/Exception';
import { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { ModelLoader } from '@/Pipeline/ModelLoading/ModelLoader';
import { StepRequirements } from '@/Pipeline/Throttle/Value/StepRequirements';

class FakeLoader implements ModelLoader {
    public readonly nbLoadsPerCapability = new Map<string, number>();
    public readonly nbUnloadsPerCapability = new Map<string, number>();

    public async load(capability: string): Promise<unknown> {
        this.nbLoadsPerCapability.set(capability, (this.nbLoadsPerCapability.get(capability) ?? 0) + 1);

        return { capability };
    }

    public async unload(capability: string, _model: unknown): Promise<void> {
        this.nbUnloadsPerCapability.set(capability, (this.nbUnloadsPerCapability.get(capability) ?? 0) + 1);
    }
}

const requirementsOf = (capabilities: readonly string[], estimatedRamBytes: number): StepRequirements =>
    new StepRequirements({ capabilities, estimatedRamBytes, canUseAccelerator: false });

const quietMemory = (): DeviceMemory => new DeviceMemory(3_000_000_000, 8_000_000_000, false, false);

const pressuredMemory = (): DeviceMemory => new DeviceMemory(3_000_000_000, 8_000_000_000, false, true);

describe('ModelCache', () => {
    it('loads every capability of the declared list once', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);
        const requirements = requirementsOf(['vad', 'speaker_id'], 160_000_000);

        await cache.load(requirements, quietMemory());
        await cache.load(requirements, quietMemory());

        expect(loader.nbLoadsPerCapability.get('vad')).toBe(1);
        expect(loader.nbLoadsPerCapability.get('speaker_id')).toBe(1);
    });

    it('loads only the capabilities a previous job left missing', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        await cache.load(requirementsOf(['vad', 'speaker_id'], 160_000_000), quietMemory());

        expect(loader.nbLoadsPerCapability.get('vad')).toBe(1);
        expect(loader.nbLoadsPerCapability.get('speaker_id')).toBe(1);
    });

    it('never loads anything when the OS reports memory pressure', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await expect(cache.load(requirementsOf(['vad', 'speaker_id'], 160_000_000), pressuredMemory())).rejects.toThrow(
            InsufficientMemoryException,
        );
        expect([...loader.nbLoadsPerCapability.keys()]).toEqual([]);
    });

    it('a tight but pressure-free reading never blocks a load', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);
        const tightMemory = new DeviceMemory(600_000_000, 8_000_000_000, false, false);

        await cache.load(requirementsOf(['vad', 'speaker_id'], 160_000_000), tightMemory);

        expect(loader.nbLoadsPerCapability.get('vad')).toBe(1);
        expect(loader.nbLoadsPerCapability.get('speaker_id')).toBe(1);
    });

    it('a reservation protects every listed capability from an eviction', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        cache.reserve('pipeline-worker', ['vad']);
        await expect(cache.load(requirementsOf(['asr'], 1_600_000_000), pressuredMemory())).rejects.toThrow(
            InsufficientMemoryException,
        );

        const reserved = cache.reserve('pipeline-worker', ['vad']);
        expect(reserved.get<{ capability: string }>('vad').capability).toBe('vad');
        expect(loader.nbUnloadsPerCapability.get('vad')).toBeUndefined();
        expect(loader.nbLoadsPerCapability.get('vad')).toBe(1);
    });

    it('an unreserved capability is evicted before a pressured load, and reloads on the next demand', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        await expect(cache.load(requirementsOf(['asr'], 1_600_000_000), pressuredMemory())).rejects.toThrow(
            InsufficientMemoryException,
        );

        expect(loader.nbUnloadsPerCapability.get('vad')).toBe(1);
        expect(() => cache.reserve('pipeline-worker', []).get('vad')).toThrow('ReservedModels holds no vad model');

        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        expect(loader.nbLoadsPerCapability.get('vad')).toBe(2);
    });

    it('freeExcept unloads the models the next demand does not list and keeps the demanded one loaded', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad', 'asr'], 1_700_000_000), quietMemory());
        await cache.freeExcept(['vad']);

        expect(loader.nbUnloadsPerCapability.get('asr')).toBe(1);
        expect(loader.nbUnloadsPerCapability.get('vad')).toBeUndefined();
        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        expect(loader.nbLoadsPerCapability.get('vad')).toBe(1);
    });

    it('embedding never coexists with asr or llm: freeExcept keeps only the demanded embedding', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['asr', 'llm', 'embedding'], 10_000_000_000), quietMemory());
        await cache.freeExcept(['embedding']);

        expect(loader.nbUnloadsPerCapability.get('asr')).toBe(1);
        expect(loader.nbUnloadsPerCapability.get('llm')).toBe(1);
        expect(loader.nbUnloadsPerCapability.get('embedding')).toBeUndefined();
        await cache.load(requirementsOf(['embedding'], 200_000_000), quietMemory());
        expect(loader.nbLoadsPerCapability.get('embedding')).toBe(1);
    });

    it('freeExcept spares a reserved model the next demand does not list', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad', 'asr'], 1_700_000_000), quietMemory());
        cache.reserve('pipeline-worker', ['vad']);
        await cache.freeExcept(['speaker_id']);

        expect(loader.nbUnloadsPerCapability.get('asr')).toBe(1);
        expect(loader.nbUnloadsPerCapability.get('vad')).toBeUndefined();
    });

    it('a finished worker job never evicts the model another owner keeps reserved', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        cache.reserve('live-vad', ['vad']);
        await cache.load(requirementsOf(['asr'], 1_600_000_000), quietMemory());
        cache.reserve('pipeline-worker', ['asr']);
        cache.releaseReservations('pipeline-worker');
        await cache.freeExcept(['speaker_id']);

        expect(loader.nbUnloadsPerCapability.get('vad')).toBeUndefined();
        expect(cache.reserve('live-vad', ['vad']).get<{ capability: string }>('vad').capability).toBe('vad');
        expect(loader.nbUnloadsPerCapability.get('asr')).toBe(1);
    });

    it('releasing one owner lifts only its own protection', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad', 'asr'], 1_700_000_000), quietMemory());
        cache.reserve('live-vad', ['vad']);
        cache.reserve('pipeline-worker', ['asr']);
        cache.releaseReservations('live-vad');
        await cache.freeExcept(['asr']);

        expect(loader.nbUnloadsPerCapability.get('vad')).toBe(1);
        expect(loader.nbUnloadsPerCapability.get('asr')).toBeUndefined();
    });

    it('freeUnreserved unloads every unreserved model and keeps reserved instances', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['vad', 'asr'], 1_700_000_000), quietMemory());
        cache.reserve('live-vad', ['vad']);
        await cache.freeUnreserved();

        expect(loader.nbUnloadsPerCapability.get('asr')).toBe(1);
        expect(loader.nbUnloadsPerCapability.get('vad')).toBeUndefined();
        await cache.load(requirementsOf(['vad'], 64_000_000), quietMemory());
        expect(loader.nbLoadsPerCapability.get('vad')).toBe(1);
    });

    it('unloads a capability so the next load installs a fresh model', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await cache.load(requirementsOf(['asr'], 1_600_000_000), quietMemory());
        await cache.unloadCapabilities(['asr']);
        await cache.load(requirementsOf(['asr'], 1_600_000_000), quietMemory());

        expect(loader.nbLoadsPerCapability.get('asr')).toBe(2);
        expect(loader.nbUnloadsPerCapability.get('asr')).toBe(1);
    });

    it('unloading a capability that is not loaded is a no-op', async () => {
        const loader = new FakeLoader();
        const cache = new ModelCache(loader);

        await expect(cache.unloadCapabilities(['asr'])).resolves.toBeUndefined();

        expect(loader.nbUnloadsPerCapability.get('asr')).toBeUndefined();
    });

    it('recognizes stale-session rejections and leaves business errors alone', () => {
        expect(ModelCache.isStaleSessionError({ code: 'SESSION_STALE', message: 'native session is stale' })).toBe(true);
        expect(ModelCache.isStaleSessionError(new Error('RESOURCE_DISPOSED: model disposed'))).toBe(true);
        expect(ModelCache.isStaleSessionError(new Error('disk full'))).toBe(false);
        expect(ModelCache.isStaleSessionError('timeout')).toBe(false);
    });
});
