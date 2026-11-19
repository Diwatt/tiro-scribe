/**
 * ExpoDeviceSignals: thermal through the thermal-status module facade, charging
 * and power saver through expo-battery (mocked), recording through
 * RecordingWatch.
 */

import { BatteryState } from 'expo-battery';
import { DeviceThermalStatus, ThermalStatus as ModuleThermalStatus, ThermalStatusLevel } from 'thermal-status';
import { ExpoDeviceSignals } from '@/Pipeline/Throttle/ExpoDeviceSignals';
import { ThermalStatus } from '@/Pipeline/Throttle/ThermalStatus';
import { RecordingWatch } from '@/Pipeline/Throttle/RecordingWatch';

jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    getPowerStateAsync: jest.fn(),
}));

const { getPowerStateAsync } = jest.requireMock('expo-battery') as {
    getPowerStateAsync: jest.Mock;
};

/** A facade fake that answers a fixed module snapshot. */
class FakeThermalStatusFacade extends DeviceThermalStatus {
    public constructor(private readonly level: ThermalStatusLevel, private readonly measuredHeadroom: number | null) {
        super();
    }

    public async getSnapshot(): Promise<ModuleThermalStatus> {
        return ModuleThermalStatus.create(this.level, this.measuredHeadroom);
    }
}

describe('ExpoDeviceSignals', () => {
    let recordingWatch: RecordingWatch;

    beforeEach(() => {
        recordingWatch = new RecordingWatch();
        getPowerStateAsync.mockReset();
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.UNPLUGGED, lowPowerMode: false });
    });

    it('maps the module level onto the pipeline thermal status', async () => {
        const signals = new ExpoDeviceSignals(recordingWatch, new FakeThermalStatusFacade(ThermalStatusLevel.Moderate, null));

        const snapshot = await signals.getSnapshot();

        expect(snapshot.thermalStatus).toBe(ThermalStatus.Moderate);
    });

    it('keeps a measured headroom as measured (Android)', async () => {
        const signals = new ExpoDeviceSignals(recordingWatch, new FakeThermalStatusFacade(ThermalStatusLevel.Light, 0.42));

        const snapshot = await signals.getSnapshot();

        expect(snapshot.thermalHeadroom).toBe(0.42);
    });

    it('charging is true when charging or full', async () => {
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.CHARGING, lowPowerMode: false });
        const signals = new ExpoDeviceSignals(recordingWatch, new FakeThermalStatusFacade(ThermalStatusLevel.Nominal, null));

        const snapshot = await signals.getSnapshot();

        expect(snapshot.isCharging).toBe(true);
    });

    it('the power saver reaches the snapshot (policy downgrade input)', async () => {
        getPowerStateAsync.mockResolvedValue({ batteryState: BatteryState.FULL, lowPowerMode: true });
        const signals = new ExpoDeviceSignals(recordingWatch, new FakeThermalStatusFacade(ThermalStatusLevel.Nominal, null));

        const snapshot = await signals.getSnapshot();

        expect(snapshot.isPowerSaverActive).toBe(true);
    });

    it('recording follows the watch', async () => {
        const signals = new ExpoDeviceSignals(recordingWatch, new FakeThermalStatusFacade(ThermalStatusLevel.Nominal, null));

        recordingWatch.startRecording();
        const whileRecording = await signals.getSnapshot();
        recordingWatch.stopRecording();
        const afterStop = await signals.getSnapshot();

        expect(whileRecording.isRecordingInProgress).toBe(true);
        expect(afterStop.isRecordingInProgress).toBe(false);
    });
});
