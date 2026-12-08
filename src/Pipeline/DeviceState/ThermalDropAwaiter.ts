import type { DeviceStatus, ThermalLevelSubscription } from 'device-status';
import { ThermalStatusMapper } from './ThermalStatusMapper';
import type { ThermalStatus } from './Value/ThermalStatus';

/**
 * ThermalDropAwaiter - one wait for the device to cool, behind the
 * SystemDeviceStateReader.whenCooled contract: it resolves on the first
 * thermal event whose level is strictly colder than the status captured at
 * arming time. The subscription opens first and a fresh reading follows it -
 * the native side only emits on level changes, so a drop that landed between
 * the caller's read and the arming would otherwise never be announced.
 * Dispose removes the subscription and the abort listener in every exit
 * path. A listener the native module never provides (Expo Go, missing
 * module) leaves the wait unresolved: the caller's probe delay decides.
 */
export class ThermalDropAwaiter {
    public readonly dropped: Promise<void>;

    private abortHandler: (() => void) | null = null;
    private isDisposed = false;
    private resolveDropped: (() => void) | null = null;
    private subscription: ThermalLevelSubscription | null = null;

    private constructor(
        private readonly fromStatus: ThermalStatus,
        private readonly deviceStatus: DeviceStatus,
        private readonly signal: AbortSignal | null,
    ) {
        this.dropped = new Promise<void>((resolve) => {
            this.resolveDropped = resolve;
        });
    }

    public static start(
        fromStatus: ThermalStatus,
        deviceStatus: DeviceStatus,
        readCurrentStatus: () => Promise<ThermalStatus>,
        signal: AbortSignal | null = null,
    ): ThermalDropAwaiter {
        const wait = new ThermalDropAwaiter(fromStatus, deviceStatus, signal);
        if (signal?.aborted) {
            return wait;
        }
        wait.abortHandler = () => wait.dispose();
        signal?.addEventListener('abort', wait.abortHandler, { once: true });
        wait.listen(readCurrentStatus);

        return wait;
    }

    /** Removes the subscription and the abort listener in every exit path:
     * the drop, the catch-up reading, the abort or an explicit dispose. An
     * aborted wait stays unresolved on purpose - nobody awaits it anymore. */
    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.unsubscribe();
    }

    private listen(readCurrentStatus: () => Promise<ThermalStatus>): void {
        this.deviceStatus
            .onLevelChanged((event) => {
                try {
                    const level = ThermalStatusMapper.toThermalStatus(event.level);
                    if (ThermalStatusMapper.isColderThan(level, this.fromStatus)) {
                        this.markDropped();
                    }
                } catch {
                    // an unknown native level maps nowhere: the probe or the next event decides
                }
            })
            .then((subscription) => {
                if (this.isDisposed) {
                    subscription.remove();

                    return;
                }
                this.subscription = subscription;
                this.readCatchUp(readCurrentStatus);
            })
            .catch(() => {
                // listener unavailable (missing native module): the caller's probe delay alone resolves the wait
            });
    }

    /** The reading that closes the arming gap: no event follows a drop that
     * happened before the subscription existed. */
    private readCatchUp(readCurrentStatus: () => Promise<ThermalStatus>): void {
        readCurrentStatus()
            .then((currentStatus) => {
                if (ThermalStatusMapper.isColderThan(currentStatus, this.fromStatus)) {
                    this.markDropped();
                }
            })
            .catch(() => {
                // unreadable reading: the next event or the probe delay decides
            });
    }

    private markDropped(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.unsubscribe();
        this.resolveDropped?.();
    }

    private unsubscribe(): void {
        if (this.abortHandler !== null) {
            this.signal?.removeEventListener('abort', this.abortHandler);
            this.abortHandler = null;
        }
        this.subscription?.remove();
        this.subscription = null;
    }
}
