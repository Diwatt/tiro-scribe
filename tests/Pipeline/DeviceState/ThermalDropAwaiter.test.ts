/**
 * ThermalDropAwaiter: resolves on the first strictly colder native level
 * event, the catch-up reading closes the arming gap, the abort unsubscribes
 * the listener, an unavailable native listener leaves the wait to the
 * caller's probe delay, and an unknown native level maps nowhere.
 */

import {
    DeviceStatus,
    ThermalStatus as ModuleThermalStatus,
    ThermalStatusLevel,
    type ThermalLevelSubscription,
} from 'device-status';
import { ThermalDropAwaiter } from '@/Pipeline/DeviceState/ThermalDropAwaiter';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';

/** A facade fake capturing the level-change listener: resolveSubscriptions()
 * resolves the arming promise the way the native bridge would. */
class LevelChangeFacade extends DeviceStatus {
    public isListenerUnavailable = false;
    public listener: ((status: ModuleThermalStatus) => void) | null = null;
    public nbActiveSubscriptions = 0;

    private readonly subscriptionResolvers: Array<(subscription: ThermalLevelSubscription) => void> = [];

    public async onLevelChanged(listener: (status: ModuleThermalStatus) => void): Promise<ThermalLevelSubscription> {
        if (this.isListenerUnavailable) {
            throw new Error('the native listener is unavailable');
        }
        this.listener = listener;

        return new Promise((resolve) => {
            this.subscriptionResolvers.push(resolve);
        });
    }

    /** Resolves every pending subscription promise and counts it active until
     * its remove() runs. */
    public resolveSubscriptions(): void {
        const resolvers = [...this.subscriptionResolvers];
        this.subscriptionResolvers.length = 0;
        for (const resolve of resolvers) {
            this.nbActiveSubscriptions += 1;
            resolve({
                remove: () => {
                    this.nbActiveSubscriptions -= 1;
                },
            });
        }
    }

    public emitLevel(level: ThermalStatusLevel): void {
        this.listener?.(ModuleThermalStatus.create(level, null));
    }

    /** Emits an unmapped native level: the facade never produces one (the
     * native side guarantees the 0..5 codes), the awaiter must survive it. */
    public emitRawLevel(rawLevel: number): void {
        // SAFETY: the native bridge guarantees the codes; this is the breach
        this.listener?.({ level: rawLevel, headroom: 0, isHeadroomMeasured: false } as unknown as ModuleThermalStatus);
    }
}

const isResolved = async (promise: Promise<void>): Promise<boolean> => {
    let isDone = false;
    void promise.then(() => {
        isDone = true;
    });
    await Promise.resolve();
    await Promise.resolve();

    return isDone;
};

/** Drains the subscription chain: the async facade wrapper resolves first,
 * the awaiter's then runs on the next tick. */
const flushMicrotasks = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
};

describe(ThermalDropAwaiter, () => {
    it('resolves on the first strictly colder level event and unsubscribes', async () => {
        const facade = new LevelChangeFacade();
        const wait = ThermalDropAwaiter.start(ThermalStatus.Moderate, facade, async () => ThermalStatus.Moderate);
        facade.resolveSubscriptions();

        expect(await isResolved(wait.dropped)).toBe(false);
        facade.emitLevel(ThermalStatusLevel.Moderate);
        expect(await isResolved(wait.dropped)).toBe(false);

        facade.emitLevel(ThermalStatusLevel.Light);
        await wait.dropped;
        expect(facade.nbActiveSubscriptions).toBe(0);
    });

    it('ignores a level that warms up', async () => {
        const facade = new LevelChangeFacade();
        const wait = ThermalDropAwaiter.start(ThermalStatus.Light, facade, async () => ThermalStatus.Light);
        facade.resolveSubscriptions();

        facade.emitLevel(ThermalStatusLevel.Moderate);
        expect(await isResolved(wait.dropped)).toBe(false);
    });

    it('the catch-up reading resolves a drop that landed before the subscription', async () => {
        const facade = new LevelChangeFacade();
        const wait = ThermalDropAwaiter.start(ThermalStatus.Severe, facade, async () => ThermalStatus.Nominal);

        facade.resolveSubscriptions();

        await wait.dropped;
        expect(facade.nbActiveSubscriptions).toBe(0);
    });

    it('the abort unsubscribes the listener and silences later events', async () => {
        const facade = new LevelChangeFacade();
        const abort = new AbortController();
        const wait = ThermalDropAwaiter.start(
            ThermalStatus.Severe,
            facade,
            async () => ThermalStatus.Severe,
            abort.signal,
        );
        facade.resolveSubscriptions();
        expect(facade.nbActiveSubscriptions).toBe(1);

        abort.abort();
        await flushMicrotasks();
        expect(facade.nbActiveSubscriptions).toBe(0);

        facade.emitLevel(ThermalStatusLevel.Nominal);
        expect(await isResolved(wait.dropped)).toBe(false);
    });

    it('a subscription settling after the abort removes itself at once', async () => {
        const facade = new LevelChangeFacade();
        const abort = new AbortController();
        ThermalDropAwaiter.start(ThermalStatus.Severe, facade, async () => ThermalStatus.Severe, abort.signal);

        abort.abort();
        facade.resolveSubscriptions();
        await flushMicrotasks();

        expect(facade.nbActiveSubscriptions).toBe(0);
    });

    it('an unavailable listener leaves the wait unresolved for the caller', async () => {
        const facade = new LevelChangeFacade();
        facade.isListenerUnavailable = true;

        const wait = ThermalDropAwaiter.start(ThermalStatus.Severe, facade, async () => ThermalStatus.Severe);

        expect(await isResolved(wait.dropped)).toBe(false);
    });

    it('an unknown native level maps nowhere and keeps the wait', async () => {
        const facade = new LevelChangeFacade();
        const wait = ThermalDropAwaiter.start(ThermalStatus.Light, facade, async () => ThermalStatus.Light);
        facade.resolveSubscriptions();

        facade.emitRawLevel(9);

        expect(await isResolved(wait.dropped)).toBe(false);
    });
});
