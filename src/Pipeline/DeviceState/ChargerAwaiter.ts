import * as Battery from 'expo-battery';

/**
 * ChargerAwaiter - one wait for the phone to start charging, behind the
 * SystemDeviceStateReader.whenCharging contract: the wait resolves on the first
 * charging signal (the initial reading - a phone already plugged never
 * transitions - or a battery-state event) and dispose removes the subscription
 * whatever the outcome. Listener unavailability (Expo Go, missing native
 * module) and a failed initial reading leave the wait to the caller's guard
 * delay (docs.expo.dev/versions/latest/sdk/battery: addBatteryStateListener,
 * getBatteryStateAsync).
 */
export class ChargerAwaiter {
    public readonly resolved: Promise<void>;

    private subscription: Battery.Subscription | null = null;
    private resolveResolved: (() => void) | null = null;

    private constructor(private readonly isChargingOf: (batteryState: Battery.BatteryState) => boolean) {
        this.resolved = new Promise<void>((resolve) => {
            this.resolveResolved = resolve;
        });
    }

    /** Opens the battery-state subscription and checks the initial reading. */
    public static start(isChargingOf: (batteryState: Battery.BatteryState) => boolean): ChargerAwaiter {
        const wait = new ChargerAwaiter(isChargingOf);
        wait.listen();
        wait.readInitial();

        return wait;
    }

    /** Removes the subscription in every exit path: the charging event, the
     * initial reading or a guard delay that won the race. */
    public dispose(): void {
        this.subscription?.remove();
        this.subscription = null;
    }

    private listen(): void {
        try {
            this.subscription = Battery.addBatteryStateListener(({ batteryState }) => {
                if (this.isChargingOf(batteryState)) {
                    this.markResolved();
                }
            });
        } catch {
            // listener unavailable (Expo Go, missing native module): the caller's guard delay alone resolves the wait
        }
    }

    /** A phone already plugged never transitions: the initial reading resolves
     * the wait on the spot; a failed reading is left to the event or the guard
     * delay. */
    private readInitial(): void {
        Battery.getBatteryStateAsync()
            .then((batteryState) => {
                if (this.isChargingOf(batteryState)) {
                    this.markResolved();
                }
            })
            .catch(() => {
                // initial reading failed: the event or the guard delay decides
            });
    }

    private markResolved(): void {
        this.subscription?.remove();
        this.subscription = null;
        this.resolveResolved?.();
    }
}
