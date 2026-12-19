/**
 * SystemDeviceStateReader: thermal through the device-status module facade,
 * charging and power saver through expo-battery (mocked), recording through
 * ActiveRecordingTracker. whenCharging resolves on the battery-state event, on an
 * already-charging initial reading, or after the guard delay - and the
 * subscription is removed exactly once in every case, including when the
 * guard delay wins while the listener is registered.
 */

import { BatteryState } from 'expo-battery';
import { DeviceStatus, ThermalStatus as ModuleThermalStatus, ThermalStatusLevel } from 'device-status';
import { SystemDeviceStateReader } from '@/Pipeline/DeviceState/SystemDeviceStateReader';
import { ThermalStatus } from '@/Pipeline/DeviceState/Value/ThermalStatus';
import { ActiveRecordingTracker } from '@/Pipeline/DeviceState/ActiveRecordingTracker';
import type { Clock } from '@/Pipeline/Clock';

jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    addBatteryStateListener: jest.fn(),
    getBatteryStateAsync: jest.fn(),
    getPowerStateAsync: jest.fn(),
    getBatteryLevelAsync: jest.fn(),
}));

const { addBatteryStateListener, getBatteryStateAsync, getPowerStateAsync, getBatteryLevelAsync } = jest.requireMock('expo-battery') as {
    addBatteryStateListener: jest.Mock;
    getBatteryStateAsync: jest.Mock;
    getPowerStateAsync: jest.Mock;
    getBatteryLevelAsync: jest.Mock;
};

/** A facade fake that answers a fixed module state. */
class FakeDeviceStatusFacade extends DeviceStatus {
    public constructor(private readonly level: ThermalStatusLevel, private readonly measuredHeadroom: number | null) {
        super();
    }

    public async getSnapshot(): Promise<ModuleThermalStatus> {
        return ModuleThermalStatus.create(this.level, this.measuredHeadroom);
    }
}

/** A clock whose sleeps never resolve: only the charging event or the initial
 * reading can resolve the wait, so a resolved test proves which one did. */
class PendingClock implements Clock {
    public now(): number {
        return 0;
    }

    public async sleep(): Promise<void> {
        return new Promise(() => {});
    }
}

class RecordingClock implements Clock {
    public readonly sleeps: number[] = [];

    public now(): number {
        return 0;
    }

    public async sleep(durationMs: number): Promise<void> {
        this.sleeps.push(durationMs);
    }
}

describe('SystemDeviceStateReader', () => {
    let recordingStatus: ActiveRecordingTracker;

    const makeReader = (clock: Clock): SystemDeviceStateReader =>
        new SystemDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(ThermalStatusLevel.Nominal, null), clock);

    const makeReaderWith = (level: ThermalStatusLevel, headroom: number | null = null): SystemDeviceStateReader =>
        new SystemDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(level, headroom), new PendingClock());

    beforeEach(() => {
        recordingStatus = new ActiveRecordingTracker();
        addBatteryStateListener.mockReset();
        getBatteryStateAsync.mockReset();
        getPowerStateAsync.mockReset();
        getBatteryLevelAsync.mockReset();
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.UNPLUGGED, lowPowerMode: false });
        getBatteryLevelAsync.mockResolvedValue(0.8);
        getBatteryStateAsync.mockResolvedValue(BatteryState.UNPLUGGED);
    });

    it('maps the module level onto the pipeline thermal status', async () => {
        const reader = makeReaderWith(ThermalStatusLevel.Moderate);

        const state = await reader.read();

        expect(state.thermalStatus).toBe(ThermalStatus.Moderate);
    });

    it('lands a failing thermal snapshot as unknown thermal, the rest of the state intact', async () => {
        class RejectingFacade extends FakeDeviceStatusFacade {
            public override async getSnapshot(): Promise<ModuleThermalStatus> {
                throw new Error('thermal snapshot failed');
            }
        }
        const reader = new SystemDeviceStateReader(recordingStatus, new RejectingFacade(ThermalStatusLevel.Nominal, null), new PendingClock());

        const state = await reader.read();

        expect(state.thermalStatus).toBe(ThermalStatus.Unknown);
        expect(state.thermalHeadroom).toBeNull();
        expect(state.isThermalHeadroomMeasured).toBe(false);
        expect(state.batteryLevel).toBe(0.8);
    });

    it('keeps the battery level as a 0-1 reading', async () => {
        getBatteryLevelAsync.mockResolvedValue(0.42);
        const reader = makeReaderWith(ThermalStatusLevel.Nominal);

        const state = await reader.read();

        expect(state.batteryLevel).toBe(0.42);
    });

    it('lands the unknown battery level (-1) as null', async () => {
        getBatteryLevelAsync.mockResolvedValue(-1);
        const reader = makeReaderWith(ThermalStatusLevel.Nominal);

        const state = await reader.read();

        expect(state.batteryLevel).toBeNull();
    });

    it('keeps a measured headroom as measured (Android)', async () => {
        const reader = makeReaderWith(ThermalStatusLevel.Light, 0.42);

        const state = await reader.read();

        expect(state.thermalHeadroom).toBe(0.42);
    });

    it('charging is true when charging or full', async () => {
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.CHARGING, lowPowerMode: false });
        const reader = makeReaderWith(ThermalStatusLevel.Nominal);

        const state = await reader.read();

        expect(state.isCharging).toBe(true);
    });

    it('the power saver reaches the state (policy downgrade input)', async () => {
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.FULL, lowPowerMode: true });
        const reader = makeReaderWith(ThermalStatusLevel.Nominal);

        const state = await reader.read();

        expect(state.isPowerSaverActive).toBe(true);
    });

    it('recording follows the watch', async () => {
        const reader = makeReaderWith(ThermalStatusLevel.Nominal);

        recordingStatus.markRecordingStarted();
        const whileRecording = await reader.read();
        recordingStatus.markRecordingStopped();
        const afterStop = await reader.read();

        expect(whileRecording.isRecordingInProgress).toBe(true);
        expect(afterStop.isRecordingInProgress).toBe(false);
    });

    describe('whenCharging', () => {
        it('resolves on a charging battery-state event and removes the subscription', async () => {
            const captured: { listener: ((event: { batteryState: BatteryState }) => void) | null } = { listener: null };
            const remove = jest.fn();
            addBatteryStateListener.mockImplementation((listener: (event: { batteryState: BatteryState }) => void) => {
                captured.listener = listener;

                return { remove };
            });
            getBatteryStateAsync.mockResolvedValue(BatteryState.UNPLUGGED);
            const reader = makeReader(new PendingClock());

            const wait = reader.whenCharging();
            if (captured.listener == null) {
                throw new Error('the battery-state listener was never registered');
            }
            captured.listener({ batteryState: BatteryState.CHARGING });
            await wait;

            expect(remove).toHaveBeenCalledTimes(1);
        });

        it('resolves from the initial reading on an already-charging phone', async () => {
            const remove = jest.fn();
            addBatteryStateListener.mockImplementation(() => ({ remove }));
            getBatteryStateAsync.mockResolvedValue(BatteryState.CHARGING);
            const reader = makeReader(new PendingClock());

            await reader.whenCharging();

            expect(remove).toHaveBeenCalledTimes(1);
        });

        it('removes the subscription when the guard delay wins while the listener is registered', async () => {
            const remove = jest.fn();
            addBatteryStateListener.mockImplementation(() => ({ remove }));
            getBatteryStateAsync.mockResolvedValue(BatteryState.UNPLUGGED);
            const clock = new RecordingClock();
            const reader = makeReader(clock);

            await reader.whenCharging();

            expect(clock.sleeps).toEqual([30000]);
            expect(remove).toHaveBeenCalledTimes(1);
        });

        it('still resolves after the guard delay when the listener is unavailable', async () => {
            addBatteryStateListener.mockImplementation(() => {
                throw new Error('listener unavailable');
            });
            const clock = new RecordingClock();
            const reader = makeReader(clock);

            await reader.whenCharging();

            // SAFETY: the fallback delay is a private constant, asserted by its value
            expect(clock.sleeps).toEqual([30000]);
        });
    });
});
