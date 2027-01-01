jest.mock('@/Core/Container', () => ({
    Container: {
        register: jest.fn(),
        get: jest.fn(() => undefined),
    },
}));

const batteryListeners: Array<(event: { batteryState: number }) => void> = [];
jest.mock('expo-battery', () => ({
    BatteryState: { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 },
    addBatteryStateListener: jest.fn((listener: (event: { batteryState: number }) => void) => {
        batteryListeners.push(listener);

        return { remove: jest.fn() };
    }),
}));

import * as Battery from 'expo-battery';
import type { AppLogger } from '@/Core/AppLogger';
import { DeviceState, PowerReading, ThermalReading, ThermalStatus } from '@/Pipeline';
import type { PipelineLifecycle, SystemDeviceStateReader } from '@/Pipeline';
import type { DiskSpaceReader } from '@/Service/DiskSpaceReader';
import { DeviceMonitor } from '@/ViewModel/Device/DeviceMonitor';

const makeLogger = (): AppLogger =>
    ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), warn: jest.fn() }) as unknown as AppLogger;

const tick = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('DeviceMonitor', () => {
    let availableBytes: jest.Mock<number, []>;
    let processingListener: ((nbJobs: number) => void) | null;

    const buildReading = (
        deviceStateReader: SystemDeviceStateReader = {
            read: jest.fn(async () => new DeviceState(
                new ThermalReading(ThermalStatus.Nominal, null, false),
                new PowerReading(false, false, null),
                false,
                null,
            )),
        } as unknown as SystemDeviceStateReader,
        logger: AppLogger = makeLogger(),
    ): DeviceMonitor => {
        const lifecycle = {
            onProcessingFinished: jest.fn((listener: (nbJobs: number) => void): (() => void) => {
                processingListener = listener;

                return () => {};
            }),
        } as unknown as PipelineLifecycle;

        return new DeviceMonitor(
            logger,
            { getAvailableBytes: availableBytes } as unknown as DiskSpaceReader,
            deviceStateReader,
            lifecycle,
        );
    };

    beforeEach(() => {
        availableBytes = jest.fn((): number => 41_000_000_000);
        processingListener = null;
        batteryListeners.length = 0;
        jest.mocked(Battery.addBatteryStateListener).mockClear();
    });

    it('reads the charging state from the device reader at construction', async () => {
        const chargingReader = {
            read: jest.fn(async () => new DeviceState(
                new ThermalReading(ThermalStatus.Nominal, null, false),
                new PowerReading(true, false, 0.9),
                false,
                null,
            )),
        } as unknown as SystemDeviceStateReader;
        const reading = buildReading(chargingReader);
        await tick();

        expect(reading.isCharging$.get()).toBe(true);
    });

    it('keeps the last charging reading when the device reader fails', async () => {
        const failingReader = {
            read: jest.fn(async (): Promise<DeviceState> => {
                throw new Error('battery unavailable');
            }),
        } as unknown as SystemDeviceStateReader;
        const logger = makeLogger();

        buildReading(failingReader, logger);
        await tick();

        expect(logger.warn).toHaveBeenCalledWith('[DeviceMonitor] charging state unreadable, keeping the last reading', {
            message: 'battery unavailable',
        });
    });

    it('follows the battery events of the platform', () => {
        const reading = buildReading();

        batteryListeners[0]?.({ batteryState: Battery.BatteryState.CHARGING });

        expect(reading.isCharging$.get()).toBe(true);
    });

    it('reads the free disk space at construction', () => {
        const reading = buildReading();

        expect(reading.availableDiskBytes$.get()).toBe(41_000_000_000);
    });

    it('rereads the free disk space when a processing pass finishes', () => {
        const reading = buildReading();
        availableBytes.mockReturnValue(39_000_000_000);

        processingListener?.(0);

        expect(reading.availableDiskBytes$.get()).toBe(39_000_000_000);
    });

    it('leaves the free disk space unknown when the platform cannot answer', () => {
        availableBytes.mockImplementation((): number => {
            throw new Error('storage unavailable');
        });
        const logger = makeLogger();

        const reading = buildReading(undefined, logger);

        expect(reading.availableDiskBytes$.get()).toBeNull();
        expect(logger.error).toHaveBeenCalledWith('[DeviceMonitor] free disk space read failed', {
            message: 'storage unavailable',
        });
    });
});
