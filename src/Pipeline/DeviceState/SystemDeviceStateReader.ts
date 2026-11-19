import { type DeviceStatus, DeviceStatusModule } from 'device-status';
import * as Battery from 'expo-battery';
import { Container } from '@/Core/Container';
import { SystemClock } from '@/Pipeline/SystemClock';
import type { Clock } from '../Clock';
import { DeviceMemory } from './DeviceMemory';
import { DeviceState } from './DeviceState';
import type { DeviceStateReader } from './DeviceStateReader';
import { RecordingStatus } from './RecordingStatus';
import { ThermalStatusMapper } from './ThermalStatusMapper';

/**
 * SystemDeviceStateReader - the DeviceStateReader implementation: thermal level and
 * headroom plus the memory reading from the device-status native module,
 * charging, power saver and battery level from expo-battery, the recording
 * state from RecordingStatus. The native side rate-limits the measured headroom
 * (at most one system call per second), so a state per unit stays cheap; failing
 * readings land as null (unknown - never blocks). The reading is pulled per
 * unit; expo-battery also ships Battery.addBatteryLevelListener (iOS and
 * Android, docs.expo.dev/versions/latest/sdk/battery) if a cached state ever
 * needs push updates - the per-unit pull makes it unnecessary today.
 */
export class SystemDeviceStateReader implements DeviceStateReader {
    /** The guard delay of whenCharging when the platform listener is
     * unavailable: the deferred unit re-asks after it. */
    private static readonly CHARGING_WAIT_FALLBACK_MS = 30000;

    public constructor(
        private readonly recordingStatus: RecordingStatus,
        // SAFETY: default is the module facade; tests inject a fake
        private readonly deviceStatus: DeviceStatus = DeviceStatusModule,
        // SAFETY: default is the system clock; tests inject a fake
        private readonly clock: Clock = Container.get(SystemClock),
    ) {}

    public async read(): Promise<DeviceState> {
        const [thermalReading, memoryReading, powerState, batteryLevel] = await Promise.all([
            this.deviceStatus.getSnapshot(),
            this.deviceStatus.getMemoryStatus().catch(() => null),
            Battery.getPowerStateAsync(),
            Battery.getBatteryLevelAsync(),
        ]);

        return new DeviceState(
            ThermalStatusMapper.map(thermalReading.level),
            thermalReading.headroom,
            this.recordingStatus.isRecordingInProgress(),
            SystemDeviceStateReader.isChargingOf(powerState.batteryState),
            powerState.lowPowerMode === true,
            SystemDeviceStateReader.batteryLevelOf(batteryLevel),
            memoryReading == null
                ? null
                : new DeviceMemory(
                      memoryReading.availableBytes,
                      memoryReading.totalBytes,
                      memoryReading.isLowRamDevice,
                  ),
        );
    }

    /** Resolves once the phone is charging (checked first - a phone already
     * plugged never transitions), on the next battery-state event, or after
     * the guard delay when the listener is unavailable (docs.expo.dev/
     * versions/latest/sdk/battery: addBatteryStateListener,
     * getBatteryStateAsync). The subscription is removed in every case: an
     * event, the initial reading, or a guard delay that wins the race. */
    public async whenCharging(): Promise<void> {
        let subscription: Battery.Subscription | null = null;
        try {
            await Promise.race([
                new Promise<void>((resolve) => {
                    const settle = (): void => {
                        subscription?.remove();
                        subscription = null;
                        resolve();
                    };
                    try {
                        subscription = Battery.addBatteryStateListener(({ batteryState }) => {
                            if (SystemDeviceStateReader.isChargingOf(batteryState)) {
                                settle();
                            }
                        });
                    } catch {
                        // listener unavailable (Expo Go, missing native module): the
                        // guard delay alone resolves the wait
                    }
                    Battery.getBatteryStateAsync()
                        .then((batteryState) => {
                            if (SystemDeviceStateReader.isChargingOf(batteryState)) {
                                settle();
                            }
                        })
                        .catch(() => {
                            // initial reading failed: the event or the guard delay decides
                        });
                }),
                this.clock.sleep(SystemDeviceStateReader.CHARGING_WAIT_FALLBACK_MS),
            ]);
        } finally {
            // SAFETY: the closures above may hold an open subscription; the null seen here is the control-flow view only
            (subscription as Battery.Subscription | null)?.remove();
            subscription = null;
        }
    }

    private static isChargingOf(batteryState: Battery.BatteryState): boolean {
        return batteryState === Battery.BatteryState.CHARGING || batteryState === Battery.BatteryState.FULL;
    }

    /** expo-battery Battery.getBatteryLevelAsync returns the level between 0
     * and 1 and -1 when unknown (docs.expo.dev/versions/latest/sdk/battery);
     * null keeps the unknown reading non-blocking. */
    private static batteryLevelOf(rawLevel: number): number | null {
        return rawLevel < 0 ? null : rawLevel;
    }
}

Container.register(SystemDeviceStateReader, () => new SystemDeviceStateReader(Container.get(RecordingStatus), DeviceStatusModule, Container.get(SystemClock)));
