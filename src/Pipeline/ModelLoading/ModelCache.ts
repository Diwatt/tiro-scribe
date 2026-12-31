import { Container } from '@/Core/Container';
import { ErrorMessage, InsufficientMemoryException } from '@/Exception';
import type { DeviceMemory } from '../DeviceState/Value/DeviceMemory';
import type { StepDemand } from '../Throttle/Value/StepDemand';
import type { ModelLoader } from './ModelLoader';
import { RegistryModelLoader } from './RegistryModelLoader';
import { ReservedModelCollection } from './Value/ReservedModelCollection';

export type { ModelLoader };

/**
 * ModelCache - the model lifecycle behind the throttle (plan § 6): load on
 * first demand, hand out frozen reservations, free what the next grant does
 * not demand and everything unreserved once the queue goes idle - an 8 GB
 * phone never keeps a 1.5 GB ASR model resident through a diarization pass or
 * after the last job. Reservations are scoped by owner: a job grant reserves
 * under the worker owner, the live vad pass under its own, and one owner's
 * release never lifts another owner's protection (a finished job can never
 * evict the model a running capture holds). The load gate reads the OS
 * memory-pressure signal (the low-memory killer margin on Android, the jetsam
 * margin on iOS): a device under pressure frees first and waits, a
 * tight-but-quiet device loads. A null (unknown) reading never blocks a load
 * - the pressure flag is calibrated on device.
 *
 * @throws InsufficientMemoryException when the OS reading reports memory
 * pressure - every unreserved model is freed first, the throttle waits for a
 * fresh reading.
 * @throws ModelUnavailableException when the loader reports the model as
 * unavailable - the throttle waits, the queue item never fails.
 */
export class ModelCache {
    private readonly loaded = new Map<string, unknown>();
    private readonly reservationsByOwner = new Map<string, Set<string>>();

    public constructor(private readonly loader: ModelLoader) {}

    public async load(requirements: StepDemand, memory: DeviceMemory | null): Promise<void> {
        const missing = requirements.capabilities.filter((capability) => !this.loaded.has(capability));
        if (missing.length === 0) {
            return;
        }
        const isUnderMemoryPressure = memory?.isUnderMemoryPressure ?? false;
        if (isUnderMemoryPressure) {
            await this.freeUnreserved();
            throw new InsufficientMemoryException(
                `The OS reports memory pressure while loading ${requirements.capabilities.join(', ')}, the throttle waits for the device to breathe`,
            );
        }
        for (const capability of missing) {
            this.loaded.set(capability, await this.loader.load(capability));
        }
    }

    /** Unloads every loaded model no owner keeps reserved and the given
     * demand does not list: the proactive half of the eviction - a step grant
     * frees what the previous steps left resident instead of stacking (the
     * ASR model leaves before the diarization pass starts). */
    public async freeExcept(capabilities: readonly string[]): Promise<void> {
        for (const [capability, model] of [...this.loaded.entries()]) {
            if (this.isReserved(capability) || capabilities.includes(capability)) {
                continue;
            }
            this.loaded.delete(capability);
            await this.loader.unload(capability, model);
        }
    }

    /** Unloads every loaded unreserved model: the queue went idle (or the
     * pass stopped), the RAM returns to the OS. */
    public async freeUnreserved(): Promise<void> {
        await this.freeExcept([]);
    }

    /** Unloads the listed capabilities whatever their reservation: after a JS
     * reload the loaded programs may be bound to the previous native session,
     * so the next load installs a fresh program instead of serving the stale
     * one. A failed unload propagates to the caller, who logs it. */
    public async unloadCapabilities(capabilities: readonly string[]): Promise<void> {
        for (const capability of capabilities) {
            const model = this.loaded.get(capability);
            if (model === undefined) {
                continue;
            }
            this.loaded.delete(capability);
            await this.loader.unload(capability, model);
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
}

Container.register(ModelCache, () => new ModelCache(Container.get(RegistryModelLoader)));
