import { Container } from '@/Core/Container';
import { ErrorMessage, InsufficientMemoryException } from '@/Exception';
import type { DeviceMemory } from '../DeviceState/Value/DeviceMemory';
import type { StepDemand } from '../Throttle/Value/StepDemand';
import { LlmProbe } from './LlmProbe';
import type { ModelLoader } from './ModelLoader';
import { RegistryModelLoader } from './RegistryModelLoader';
import { ReservedModelCollection } from './Value/ReservedModelCollection';

export type { ModelLoader };

/**
 * ModelCache - the model lifecycle behind the throttle: load on first demand,
 * reservations scoped by owner, eviction of what the next grant does not demand
 * and of everything unreserved on idle. A null memory reading never blocks.
 * @throws InsufficientMemoryException under OS pressure; ModelUnavailableException when unavailable.
 */
export class ModelCache {
    private lastFreeExceptMs: number | null = null;
    private readonly loaded = new Map<string, unknown>();
    private readonly reservationsByOwner = new Map<string, Set<string>>();

    public constructor(
        private readonly loader: ModelLoader,
        // SAFETY: an absent probe stays silent; the container supplies the logging one.
        private readonly probe: LlmProbe = LlmProbe.silent(),
    ) {}

    public async load(requirements: StepDemand, memory: DeviceMemory | null): Promise<void> {
        const missing = requirements.capabilities.filter((capability) => !this.loaded.has(capability));
        if (missing.length === 0) {
            this.logWarmLoads(requirements.capabilities, memory);
            this.lastFreeExceptMs = null;

            return;
        }
        const isUnderMemoryPressure = memory?.isUnderMemoryPressure ?? false;
        if (isUnderMemoryPressure) {
            await this.freeUnreserved();
            throw new InsufficientMemoryException(
                `The OS reports memory pressure while loading ${requirements.capabilities.join(', ')}, the throttle waits for the device to breathe`,
            );
        }
        this.logWarmLoads(
            requirements.capabilities.filter((capability) => this.loaded.has(capability)),
            memory,
        );
        for (const capability of missing) {
            const startedAtMs = Date.now();
            this.loaded.set(capability, await this.loader.load(capability));
            this.probe.logModelLoad(capability, false, this.lastFreeExceptMs, Date.now() - startedAtMs, memory);
        }
        this.lastFreeExceptMs = null;
    }

    /** Unloads every loaded model no owner keeps reserved and the given demand
     * does not list: the proactive half of the eviction. */
    public async freeExcept(capabilities: readonly string[]): Promise<void> {
        let totalUnloadMs: number | null = null;
        for (const [capability, model] of [...this.loaded.entries()]) {
            if (this.isReserved(capability) || capabilities.includes(capability)) {
                continue;
            }
            this.loaded.delete(capability);
            const startedAtMs = Date.now();
            await this.loader.unload(capability, model);
            const unloadMs = Date.now() - startedAtMs;
            this.probe.logModelUnload(capability, unloadMs);
            totalUnloadMs = (totalUnloadMs ?? 0) + unloadMs;
        }
        this.lastFreeExceptMs = totalUnloadMs;
    }

    /** Unloads every loaded unreserved model: the queue went idle (or the
     * pass stopped), the RAM returns to the OS. */
    public async freeUnreserved(): Promise<void> {
        await this.freeExcept([]);
    }

    /** Unloads the listed capabilities whatever their reservation: after a JS
     * reload the next load installs a fresh program instead of the stale one. */
    public async unloadCapabilities(capabilities: readonly string[]): Promise<void> {
        for (const capability of capabilities) {
            const model = this.loaded.get(capability);
            if (model === undefined) {
                continue;
            }
            this.loaded.delete(capability);
            const startedAtMs = Date.now();
            await this.loader.unload(capability, model);
            this.probe.logModelUnload(capability, Date.now() - startedAtMs);
        }
    }

    /** Whether a thrown value reports a native session gone stale (a Metro
     * reload replaced the runtime under the loaded programs): its code or
     * message names the stale session or the disposed model. */
    public static isStaleSessionError(error: unknown): boolean {
        const described = ErrorMessage.describe(error).toLowerCase();

        return (
            described.includes('session_stale') ||
            described.includes('stale session') ||
            described.includes('session expired') ||
            described.includes('resource_disposed') ||
            described.includes('model disposed') ||
            (described.includes('session') && described.includes('disposed'))
        );
    }

    /** True while an owner other than the given one keeps a model reserved:
     * no second heavy model loads on top of a reserved one. */
    public hasForeignReservation(owner: string): boolean {
        for (const [reservingOwner, capabilities] of this.reservationsByOwner) {
            if (reservingOwner !== owner && capabilities.size > 0) {
                return true;
            }
        }

        return false;
    }

    /** The frozen reservation of one owner: nothing it lists can be freed
     * until this owner's releaseReservations. A fresh demand from the same
     * owner replaces its previous reservation. */
    public reserve(owner: string, capabilities: readonly string[]): ReservedModelCollection {
        this.reservationsByOwner.set(owner, new Set(capabilities));

        return ReservedModelCollection.create(this.loaded);
    }

    /** Ends one owner's reservation: the other owners keep theirs. */
    public releaseReservations(owner: string): void {
        this.reservationsByOwner.delete(owner);
    }

    private isReserved(capability: string): boolean {
        for (const reserved of this.reservationsByOwner.values()) {
            if (reserved.has(capability)) {
                return true;
            }
        }

        return false;
    }

    private logWarmLoads(capabilities: readonly string[], memory: DeviceMemory | null): void {
        for (const capability of capabilities) {
            if (this.loaded.has(capability)) {
                this.probe.logModelLoad(capability, true, this.lastFreeExceptMs, 0, memory);
            }
        }
    }
}

Container.register(ModelCache, () => new ModelCache(Container.get(RegistryModelLoader), Container.get(LlmProbe)));
