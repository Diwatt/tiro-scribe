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
import { TuningConsoleState } from '@/DevConsole/State/TuningConsoleState';
import { AdaptiveDutyCycleCalibration } from '@/Entity/AdaptiveDutyCycleCalibration';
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

describe('TuningConsoleState', () => {
    it('exports the journal headed by the calibration snapshot', async () => {
        const logger = new AppLogger({ isDev: true } as unknown as AppConfig);
        const tuningLogFile = logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }
        const state = new TuningConsoleState(
            logger,
            { deleteCalibration: jest.fn(async (): Promise<void> => undefined) } as unknown as AdaptiveDutyCycleCalibrationRepository,
            {
                getCalibrationSnapshot: makeCalibration,
                resetLearning: jest.fn(),
            } as unknown as StepJobThrottler,
        );

        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        await waitForLines(tuningLogFile, 1);

        await state.exportLogs();

        const shareMock = Sharing.shareAsync as jest.Mock;
        expect(shareMock).toHaveBeenCalledTimes(1);
        const uri = shareMock.mock.calls[0][0] as string;
        expect(uri).toContain('tiro-tuning-iPad8,10-');
        const lines = parseLines(await new File(uri).text());
        expect(lines[0].type).toBe('calibration_snapshot');
        expect((lines[0].calibration as { modelId: string }).modelId).toBe('iPad8,10');
        expect(lines[1].type).toBe('boot');
    });

    it('resets the journal, the persisted calibration and the learning', async () => {
        const logger = new AppLogger({ isDev: true } as unknown as AppConfig);
        const tuningLogFile = logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }
        const deleteCalibration = jest.fn(async (): Promise<void> => undefined);
        const resetLearning = jest.fn();
        const state = new TuningConsoleState(
            logger,
            { deleteCalibration } as unknown as AdaptiveDutyCycleCalibrationRepository,
            { getCalibrationSnapshot: makeCalibration, resetLearning } as unknown as StepJobThrottler,
        );

        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        await waitForLines(tuningLogFile, 1);
        expect(tuningLogFile.exists).toBe(true);

        await state.resetData();

        expect(tuningLogFile.exists).toBe(false);
        expect(deleteCalibration).toHaveBeenCalledTimes(1);
        expect(resetLearning).toHaveBeenCalledTimes(1);
        expect(state.logSizeSummary.get()).toBe('tuning logs: 0 B');
    });
});
