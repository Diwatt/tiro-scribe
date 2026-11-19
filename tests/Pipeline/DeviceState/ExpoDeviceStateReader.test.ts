/**
 * ExpoDeviceStateReader: thermal through the device-status module facade, charging
 * and power saver through expo-battery (mocked), recording through
 * RecordingStatus.
 */

import { BatteryState } from 'expo-battery';
import { DeviceStatus, ThermalStatus as ModuleThermalStatus, ThermalStatusLevel } from 'device-status';
import { ExpoDeviceStateReader } from '@/Pipeline/DeviceState/ExpoDeviceStateReader';
import { ThermalStatus } from '@/Pipeline/DeviceState/ThermalStatus';
import { RecordingStatus } from '@/Pipeline/DeviceState/RecordingStatus';

jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    getPowerStateAsync: jest.fn(),
}));

const { getPowerStateAsync } = jest.requireMock('expo-battery') as {
    getPowerStateAsync: jest.Mock;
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

describe('ExpoDeviceStateReader', () => {
    let recordingStatus: RecordingStatus;

    beforeEach(() => {
        recordingStatus = new RecordingStatus();
        getPowerStateAsync.mockReset();
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.UNPLUGGED, lowPowerMode: false });
    });

    it('maps the module level onto the pipeline thermal status', async () => {
        const reader = new ExpoDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(ThermalStatusLevel.Moderate, null));

        const state = await reader.read();

        expect(state.thermalStatus).toBe(ThermalStatus.Moderate);
    });

    it('keeps a measured headroom as measured (Android)', async () => {
        const reader = new ExpoDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(ThermalStatusLevel.Light, 0.42));

        const state = await reader.read();

        expect(state.thermalHeadroom).toBe(0.42);
    });

    it('charging is true when charging or full', async () => {
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.CHARGING, lowPowerMode: false });
        const reader = new ExpoDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(ThermalStatusLevel.Nominal, null));

        const state = await reader.read();

        expect(state.isCharging).toBe(true);
    });

    it('the power saver reaches the state (policy downgrade input)', async () => {
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.FULL, lowPowerMode: true });
        const reader = new ExpoDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(ThermalStatusLevel.Nominal, null));

        const state = await reader.read();

        expect(state.isPowerSaverActive).toBe(true);
    });

    it('recording follows the watch', async () => {
        const reader = new ExpoDeviceStateReader(recordingStatus, new FakeDeviceStatusFacade(ThermalStatusLevel.Nominal, null));

        recordingStatus.startRecording();
        const whileRecording = await reader.read();
        recordingStatus.stopRecording();
        const afterStop = await reader.read();

        expect(whileRecording.isRecordingInProgress).toBe(true);
        expect(afterStop.isRecordingInProgress).toBe(false);
    });
});
