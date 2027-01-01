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
import type { AppLogger } from '@/Core/AppLogger';
import { DeviceMemory } from '@/Pipeline/DeviceState/Value/DeviceMemory';
import { LlmProbe } from '@/Pipeline/ModelLoading/LlmProbe';
import { ModelCache } from '@/Pipeline/ModelLoading/ModelCache';
import type { ModelLoader } from '@/Pipeline/ModelLoading/ModelLoader';
import { StepDemand } from '@/Pipeline/Throttle/Value/StepDemand';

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

const requirementsOf = (capabilities: readonly string[], estimatedRamBytes: number): StepDemand =>
    new StepDemand({ capabilities, estimatedRamBytes });

const quietMemory = (): DeviceMemory => new DeviceMemory(3_000_000_000, 8_000_000_000, false, false);

const pressuredMemory = (): DeviceMemory => new DeviceMemory(3_000_000_000, 8_000_000_000, false, true);

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const probePayloadsOf = (logger: AppLogger): Array<Record<string, unknown>> =>
    (logger.info as jest.Mock).mock.calls.map((call) =>
        JSON.parse(String(call[0]).slice(LlmProbe.PREFIX.length + 1)) as Record<string, unknown>,
    );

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
        expect(() => cache.reserve('pipeline-worker', []).get('vad')).toThrow('ReservedModelCollection holds no vad model');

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

    it('probes the embedding to llm switch with timings, catalogue ids and memory', async () => {
        const loader = new FakeLoader();
        const logger = makeLogger();
        const cache = new ModelCache(loader, new LlmProbe(logger));

        await cache.load(requirementsOf(['embedding'], 160_000_000), quietMemory());
        await cache.freeExcept(['llm']);
        await cache.load(requirementsOf(['llm'], 2_900_000_000), quietMemory());

        const payloads = probePayloadsOf(logger);
        expect(payloads).toHaveLength(3);
        expect(payloads[0]).toEqual({
            event: 'model_load',
            capability: 'embedding',
            modelId: 'paraphrase-multilingual-minilm-l12-v2',
            wasWarm: false,
            unloadMs: null,
            loadMs: expect.any(Number),
            availableRamBeforeMb: 3000,
            availableRamAfterMb: null,
        });
        expect(payloads[1]).toEqual({
            event: 'model_unload',
            capability: 'embedding',
            modelId: 'paraphrase-multilingual-minilm-l12-v2',
            unloadMs: expect.any(Number),
        });
        expect(payloads[2]).toEqual({
            event: 'model_load',
            capability: 'llm',
            modelId: 'gemma-4-e2b',
            wasWarm: false,
            unloadMs: expect.any(Number),
            loadMs: expect.any(Number),
            availableRamBeforeMb: 3000,
            availableRamAfterMb: null,
        });
    });

    it('marks an already loaded probed capability as warm without any load time', async () => {
        const loader = new FakeLoader();
        const logger = makeLogger();
        const cache = new ModelCache(loader, new LlmProbe(logger));

        await cache.load(requirementsOf(['llm'], 2_900_000_000), quietMemory());
        await cache.load(requirementsOf(['llm'], 2_900_000_000), quietMemory());

        expect(probePayloadsOf(logger)[1]).toEqual({
            event: 'model_load',
            capability: 'llm',
            modelId: 'gemma-4-e2b',
            wasWarm: true,
            unloadMs: null,
            loadMs: 0,
            availableRamBeforeMb: 3000,
            availableRamAfterMb: null,
        });
    });

    it('never probes capabilities outside llm and embedding', async () => {
        const loader = new FakeLoader();
        const logger = makeLogger();
        const cache = new ModelCache(loader, new LlmProbe(logger));

        await cache.load(requirementsOf(['vad', 'asr'], 1_700_000_000), quietMemory());
        await cache.freeExcept([]);
        await cache.unloadCapabilities(['asr']);

        expect(logger.info).not.toHaveBeenCalled();
    });

    it('reports a null memory reading on the probe line', async () => {
        const loader = new FakeLoader();
        const logger = makeLogger();
        const cache = new ModelCache(loader, new LlmProbe(logger));

        await cache.load(requirementsOf(['embedding'], 160_000_000), null);

        expect(probePayloadsOf(logger)[0]).toMatchObject({
            availableRamBeforeMb: null,
            availableRamAfterMb: null,
        });
    });

    it('probes a forced unload of a probed capability', async () => {
        const loader = new FakeLoader();
        const logger = makeLogger();
        const cache = new ModelCache(loader, new LlmProbe(logger));

        await cache.load(requirementsOf(['llm'], 2_900_000_000), quietMemory());
        await cache.unloadCapabilities(['llm']);

        expect(probePayloadsOf(logger)[1]).toEqual({
            event: 'model_unload',
            capability: 'llm',
            modelId: 'gemma-4-e2b',
            unloadMs: expect.any(Number),
        });
    });

    it('recognizes stale-session rejections and leaves business errors alone', () => {
        expect(ModelCache.isStaleSessionError({ code: 'SESSION_STALE', message: 'native session is stale' })).toBe(true);
        expect(ModelCache.isStaleSessionError(new Error('RESOURCE_DISPOSED: model disposed'))).toBe(true);
        expect(ModelCache.isStaleSessionError(new Error('disk full'))).toBe(false);
        expect(ModelCache.isStaleSessionError('timeout')).toBe(false);
    });

    it('reports a reservation held by another owner, never the asking one', () => {
        const cache = new ModelCache(new FakeLoader());

        expect(cache.hasForeignReservation('pseudonym-suggester')).toBe(false);
        cache.reserve('pipeline-worker', ['asr']);

        expect(cache.hasForeignReservation('pseudonym-suggester')).toBe(true);
        expect(cache.hasForeignReservation('pipeline-worker')).toBe(false);
    });

    it('a released or empty reservation never reads as foreign', () => {
        const cache = new ModelCache(new FakeLoader());
        cache.reserve('pipeline-worker', ['asr']);
        cache.releaseReservations('pipeline-worker');
        cache.reserve('live-vad', []);

        expect(cache.hasForeignReservation('pseudonym-suggester')).toBe(false);
    });
});
