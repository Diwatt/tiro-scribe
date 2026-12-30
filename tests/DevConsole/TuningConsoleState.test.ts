// The gate's global mock replaces the module: restore the real one so the
// tuning channel runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

// The global setup mocks react-native-logs away: restore the real logger
// so the file transport under test actually writes.
jest.unmock('react-native-logs');

jest.mock('expo-sharing', () => ({
    isAvailableAsync: jest.fn(async (): Promise<boolean> => true),
    shareAsync: jest.fn(async (): Promise<void> => undefined),
}));

import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { DeviceLogLocation } from '@/Core/DeviceLogLocation';
import { TuningConsoleState } from '@/DevConsole/State/TuningConsoleState';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
import { BootTuningReporter } from '@/Pipeline/TuningLog/BootTuningReporter';
import { BootTuningEvent } from '@/Pipeline/TuningLog/Value/BootTuningEvent';
import type { StepJobThrottler } from '@/Pipeline/Throttle/StepJobThrottler';
import type { AdaptiveDutyCycleCalibrationRepository } from '@/Repository/AdaptiveDutyCycleCalibrationRepository';

const waitForLines = async (file: File, nbLines: number): Promise<string> => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const raw = file.exists ? await file.text() : '';
        const lines = raw.split('\n').filter((line) => line.length > 0);
        if (lines.length >= nbLines) {
            return raw;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
    }

    return file.exists ? file.text() : '';
};

const parseLines = (raw: string): Array<Record<string, unknown>> =>
    raw
        .trim()
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>);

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

const makeResetCalibration = (): AdaptiveDutyCycleCalibration =>
    new AdaptiveDutyCycleCalibration({ modelId: 'iPad8,10', platform: 'iPadOS' });

const makeBootReporter = (logger: AppLogger): BootTuningReporter =>
    new BootTuningReporter(
        logger,
        {
            read: jest.fn(async () => ({ memory: { totalBytes: 5_976_000_000, isLowRamDevice: false } })),
        } as never,
    );

describe('TuningConsoleState', () => {
    it('exports the journal headed by the calibration reading', async () => {
        const logger = new AppLogger({ isDev: true } as unknown as AppConfig, new DeviceLogLocation());
        const tuningLogFile = logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }
        const state = new TuningConsoleState(
            logger,
            { deleteCalibration: jest.fn(async (): Promise<void> => undefined) } as unknown as AdaptiveDutyCycleCalibrationRepository,
            {
                getCalibration: makeCalibration,
                resetLearning: jest.fn(),
            } as unknown as StepJobThrottler,
            makeBootReporter(logger),
        );

        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        await waitForLines(tuningLogFile, 1);

        await state.exportLogs();

        const shareMock = Sharing.shareAsync as jest.Mock;
        expect(shareMock).toHaveBeenCalledTimes(1);
        const uri = shareMock.mock.calls[0][0] as string;
        expect(uri).toContain('tiro-tuning-iPad8,10-');
        const lines = parseLines(await new File(uri).text());
        expect(lines[0].type).toBe('calibration');
        expect((lines[0].calibration as { modelId: string }).modelId).toBe('iPad8,10');
        expect(lines[1].type).toBe('boot');
    });

    it('resets the journal, the persisted calibration and the learning, then emits a boot line with the fresh calibration', async () => {
        const logger = new AppLogger({ isDev: true } as unknown as AppConfig, new DeviceLogLocation());
        const tuningLogFile = logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }
        const deleteCalibration = jest.fn(async (): Promise<void> => undefined);
        let calibration = makeCalibration();
        const resetLearning = jest.fn(() => {
            calibration = makeResetCalibration();
        });
        const state = new TuningConsoleState(
            logger,
            { deleteCalibration } as unknown as AdaptiveDutyCycleCalibrationRepository,
            { getCalibration: () => calibration, resetLearning } as unknown as StepJobThrottler,
            makeBootReporter(logger),
        );

        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        await waitForLines(tuningLogFile, 1);
        expect(tuningLogFile.exists).toBe(true);

        await state.resetData();

        expect(deleteCalibration).toHaveBeenCalledTimes(1);
        expect(resetLearning).toHaveBeenCalledTimes(1);
        expect(tuningLogFile.exists).toBe(true);
        const lines = parseLines(await tuningLogFile.text());
        expect(lines).toHaveLength(1);
        expect(lines[0]).toEqual(
            expect.objectContaining({
                type: 'boot',
                modelId: expect.any(String),
                platform: expect.any(String),
                osVersion: expect.any(String),
                totalMemoryMb: 5976,
                isLowRamDevice: false,
            }),
        );
        expect(lines[0].loadedCalibration).toEqual(
            expect.objectContaining({
                chargingRatio: 0.1,
                chargingSessionsObserved: 0,
                batteryRatio: 0.1,
                batterySessionsObserved: 0,
                baselineLongRtf: null,
            }),
        );
        expect(state.logSizeSummary$.get()).not.toBe('tuning logs: 0 B');
    });

    it('exports the boot line first after a reset, without an app reload', async () => {
        const logger = new AppLogger({ isDev: true } as unknown as AppConfig, new DeviceLogLocation());
        const tuningLogFile = logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }
        let calibration = makeCalibration();
        const state = new TuningConsoleState(
            logger,
            { deleteCalibration: jest.fn(async (): Promise<void> => undefined) } as unknown as AdaptiveDutyCycleCalibrationRepository,
            {
                getCalibration: () => calibration,
                resetLearning: jest.fn(() => {
                    calibration = makeResetCalibration();
                }),
            } as unknown as StepJobThrottler,
            makeBootReporter(logger),
        );

        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        await waitForLines(tuningLogFile, 1);

        await state.resetData();
        await state.exportLogs();

        const shareMock = Sharing.shareAsync as jest.Mock;
        expect(shareMock).toHaveBeenCalledTimes(1);
        const uri = shareMock.mock.calls[0][0] as string;
        const lines = parseLines(await new File(uri).text());
        expect(lines).toHaveLength(2);
        expect(lines[0].type).toBe('calibration');
        expect(lines[1].type).toBe('boot');
        expect(lines[1].loadedCalibration).toEqual(
            expect.objectContaining({
                chargingRatio: 0.1,
                chargingSessionsObserved: 0,
                batteryRatio: 0.1,
                batterySessionsObserved: 0,
            }),
        );
    });
});
