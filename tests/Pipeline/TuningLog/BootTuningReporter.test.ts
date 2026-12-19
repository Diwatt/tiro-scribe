import type { AppLogger } from '@/Core/AppLogger';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { BootTuningReporter } from '@/Pipeline/TuningLog/BootTuningReporter';
import type { BootTuningEvent } from '@/Pipeline/TuningLog/Value/BootTuningEvent';

const makeLogger = (): { logger: AppLogger; loggedEvents: object[] } => {
    const loggedEvents: object[] = [];
    const logger = {
        getChannel: jest.fn(() => ({
            logEvent: jest.fn((event: object) => {
                loggedEvents.push(event);
            }),
        })),
    } as unknown as AppLogger;

    return { logger, loggedEvents };
};

const makeCalibration = (): AdaptiveDutyCycleCalibration =>
    new AdaptiveDutyCycleCalibration({
        modelId: 'iPad8,10',
        platform: 'iPadOS',
        chargingRatio: 0.2,
        chargingSessionsObserved: 3,
        batteryRatio: 0.1,
        batterySessionsObserved: 1,
        baselineLongRtf: 0.85,
    });

describe('BootTuningReporter', () => {
    it('logs the boot line with the memory reading and the calibration in effect', async () => {
        const { logger, loggedEvents } = makeLogger();
        const calibration = makeCalibration();
        const deviceStateReader = {
            read: jest.fn(async () => ({ memory: { totalBytes: 5_976_000_400, isLowRamDevice: false } })),
        };
        const reporter = new BootTuningReporter(logger, deviceStateReader as never);

        const bootEvent = await reporter.report(calibration);

        expect(loggedEvents).toHaveLength(1);
        expect(loggedEvents[0]).toBe(bootEvent);
        expect(bootEvent.type).toBe('boot');
        expect(bootEvent.modelId).toBe('iPhone14');
        expect(bootEvent.totalMemoryMb).toBe(5976);
        expect(bootEvent.isLowRamDevice).toBe(false);
        expect(bootEvent.loadedCalibration).toBe(calibration);
    });

    it('leaves the memory fields null when the device carries no memory reading', async () => {
        const { logger, loggedEvents } = makeLogger();
        const reporter = new BootTuningReporter(logger, { read: jest.fn(async () => ({ memory: null })) } as never);

        const bootEvent = (await reporter.report(null)) as BootTuningEvent;

        expect(loggedEvents).toHaveLength(1);
        expect(bootEvent.totalMemoryMb).toBeNull();
        expect(bootEvent.isLowRamDevice).toBeNull();
        expect(bootEvent.loadedCalibration).toBeNull();
    });

    it('still logs the boot line when reading the device state fails', async () => {
        const { logger, loggedEvents } = makeLogger();
        const reporter = new BootTuningReporter(
            logger,
            {
                read: jest.fn(async () => {
                    throw new Error('device state unreadable');
                }),
            } as never,
        );

        const bootEvent = await reporter.report(null);

        expect(loggedEvents).toHaveLength(1);
        expect(bootEvent.totalMemoryMb).toBeNull();
        expect(bootEvent.isLowRamDevice).toBeNull();
    });
});
