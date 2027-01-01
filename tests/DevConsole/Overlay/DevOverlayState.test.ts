/**
 * DevOverlayState tests: the state adapts the pipeline activity's
 * subscribe/getReading to its observable, and the enabled switch persists
 * its value.
 */

import type { AppLogger } from '@/Core/AppLogger';
import type { QueueItemRepository } from '@/Repository/QueueItemRepository';
import type { AsrSegmentRepository } from '@/Repository/AsrSegmentRepository';
import {
    ActivityPhase,
    ActivityStepJob,
    ActivityWait,
    DeviceMemory,
    DeviceState,
    PipelineActivity,
    ThermalReading,
    PowerReading,
    ThermalStatus,
    WaitReason,
    Pace,
} from '@/Pipeline';
import { StepKey } from '@/Entity';
import { DevOverlayState } from '@/DevConsole/Overlay/DevOverlayState';

jest.mock('@react-native-async-storage/async-storage', () => ({
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    getPowerStateAsync: jest.fn().mockResolvedValue({ batteryState: 2, lowPowerMode: false }),
    getBatteryLevelAsync: jest.fn().mockResolvedValue(0.72),
    addBatteryStateListener: jest.fn(),
    addBatteryLevelListener: jest.fn(),
}));

jest.mock('device-status', () => ({
    ...jest.requireActual('device-status'),
    DeviceStatusModule: {
        getSnapshot: jest.fn().mockResolvedValue({ level: 1, headroom: 0.4 }),
        onLevelChanged: jest.fn().mockRejectedValue(new Error('listener unavailable')),
    },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';

const makeLogger = (): AppLogger => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() } as unknown as AppLogger);

const makeQueueRepository = (): QueueItemRepository =>
    ({ find: jest.fn().mockRejectedValue(new Error('the database is not open yet')) }) as unknown as QueueItemRepository;

const makeAsrSegmentRepository = (nbSegments: number): AsrSegmentRepository =>
    ({ countForEncounter: jest.fn().mockResolvedValue(nbSegments) }) as unknown as AsrSegmentRepository;

const pumpMicrotasks = async (): Promise<void> => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
        await Promise.resolve();
    }
};

describe('DevOverlayState', () => {
    it('adapts a pipeline activity write into its display reading', async () => {
        const activity = new PipelineActivity();
        const state = new DevOverlayState(activity, () => makeQueueRepository(), () => makeAsrSegmentRepository(8), makeLogger());

        activity.setPhase(ActivityPhase.Processing);
        activity.setLastDeviceState(
            new DeviceState(
                new ThermalReading(ThermalStatus.Nominal, 0.2, false),
                new PowerReading(true, false, 0.87),
                false,
                new DeviceMemory(1_000_000_000, 8_000_000_000, false, false),
            ),
        );
        activity.setCurrentStepJob(new ActivityStepJob('enc-1', StepKey.Asr, 2, 1_000));
        activity.setPace(Pace.Normal);
        await pumpMicrotasks();

        const reading = state.overlay$.get();
        expect(reading.activity.phase).toBe(ActivityPhase.Processing);
        expect(reading.getJobLabel(1_000)).toBe('Asr · 8 transcribed · 0:00');
        expect(reading.getQueueLabel()).toBeNull(); // the database is closed: no counters yet
    });

    it('seeds the live battery and thermal readings once at construction', async () => {
        const state = new DevOverlayState(new PipelineActivity(), () => makeQueueRepository(), () => makeAsrSegmentRepository(0), makeLogger());
        await pumpMicrotasks();

        const reading = state.overlay$.get();
        expect(reading.device.live.batteryLevel).toBe(0.72);
        expect(reading.device.live.isCharging).toBe(true);
        expect(reading.device.live.thermalStatus).toBe(ThermalStatus.Light);
        expect(reading.activity.phase).toBe(ActivityPhase.Idle);
    });

    it('publishes the wait the throttle recorded', async () => {
        const activity = new PipelineActivity();
        const state = new DevOverlayState(activity, () => makeQueueRepository(), () => makeAsrSegmentRepository(8), makeLogger());

        activity.setWait(new ActivityWait(WaitReason.CooldownPause, null, 1000, 20_000));
        activity.setPhase(ActivityPhase.Waiting);
        await pumpMicrotasks();

        const reading = state.overlay$.get();
        expect(reading.getWaitingLabel(11_000)).toBe('duty-cycle cooldown · 10s left');
        expect(reading.getCooldownRemainingMs(11_000)).toBe(10_000);
    });

    it('clamps the launcher position inside the window', () => {
        expect(DevOverlayState.clampLauncherPosition(10, 20, 44, 400, 800)).toEqual({ x: 10, y: 20 });
        expect(DevOverlayState.clampLauncherPosition(-30, -5, 44, 400, 800)).toEqual({ x: 0, y: 0 });
        expect(DevOverlayState.clampLauncherPosition(9999, 9999, 44, 400, 800)).toEqual({ x: 356, y: 756 });
        expect(DevOverlayState.clampLauncherPosition(10, 10, 44, 30, 20)).toEqual({ x: 0, y: 0 });
    });

    it('moves the launcher clamped and persists the dropped position', async () => {
        const state = new DevOverlayState(new PipelineActivity(), () => makeQueueRepository(), () => makeAsrSegmentRepository(0), makeLogger());

        state.moveLauncherTo(500, -10, 44, 400, 800);
        expect(state.launcherPosition$.get()).toEqual({ x: 356, y: 0 });

        state.persistLauncherPosition();
        expect(AsyncStorage.setItem).toHaveBeenCalledWith('dev-overlay-launcher-position', JSON.stringify({ x: 356, y: 0 }));
    });

    it('the enabled switch persists its value', async () => {
        const state = new DevOverlayState(new PipelineActivity(), () => makeQueueRepository(), () => makeAsrSegmentRepository(0), makeLogger());

        state.setEnabled(true);
        expect(state.isEnabled$.get()).toBe(true);
        expect(AsyncStorage.setItem).toHaveBeenCalledWith('dev-overlay-enabled', '1');

        state.setEnabled(false);
        expect(state.isEnabled$.get()).toBe(false);
        expect(AsyncStorage.setItem).toHaveBeenCalledWith('dev-overlay-enabled', '0');
    });
});
