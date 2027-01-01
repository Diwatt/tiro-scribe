// The gate's global mock replaces the module: restore the real one so the
// tuning channel runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

// The global setup mocks react-native-logs away: restore the real logger
// so the file transport under test actually writes.
jest.unmock('react-native-logs');

// The app log file goes through the blob util: record its calls.
jest.mock('react-native-blob-util', () => ({
    __esModule: true,
    default: {
        fs: {
            dirs: { SDCardDir: '', DocumentDir: '/documents' },
            appendFile: jest.fn(async () => 0),
            exists: jest.fn(async () => true),
            mkdir: jest.fn(async () => undefined),
            mv: jest.fn(async () => true),
            writeFile: jest.fn(async () => undefined),
        },
    },
}));

import type { File } from 'expo-file-system';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { DeviceLogLocation } from '@/Core/DeviceLogLocation';
import { TiroScribeException } from '@/Exception';
import { SegmentPlace } from '@/Pipeline/Step/Value/SegmentPlace';
import { StepJobTiming } from '@/Pipeline/Step/Value/StepJobTiming';
import { AsrSegmentTuningEvent } from '@/Pipeline/TuningLog/Value/AsrSegmentTuningEvent';
import { BootTuningEvent } from '@/Pipeline/TuningLog/Value/BootTuningEvent';
import { PostJobDeviceReading } from '@/Pipeline/TuningLog/Value/PostJobDeviceReading';

const APP_LOG_PATH = '/documents/logs/app.log';

const makeLogger = (options: { isDev?: boolean; isScenarioMode?: boolean } = {}): AppLogger =>
    new AppLogger(
        {
            isDev: options.isDev ?? true,
            isScenarioMode: options.isScenarioMode ?? false,
        } as unknown as AppConfig,
        new DeviceLogLocation(),
    );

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

describe('AppLogger tuning channel', () => {
    it('appends one valid JSON object per line with ts and type', async () => {
        const logger = makeLogger();
        const tuningLogFile = logger.getChannel(AppLogger.TUNING_CHANNEL).getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }

        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        logger.getChannel(AppLogger.TUNING_CHANNEL).logEvent(
            new AsrSegmentTuningEvent(
                new StepJobTiming('enc-1', new SegmentPlace(3, 4, true, false), 20_000, 18_000, 0.9),
                new PostJobDeviceReading('nominal', null, false, true, 0.9, 3000),
                0.1,
                0,
            ),
        );
        const lines = parseLines(await waitForLines(tuningLogFile, 2));

        expect(lines).toHaveLength(2);
        expect(lines[0].type).toBe('boot');
        expect(lines[0].modelId).toBe('iPad8,10');
        expect(typeof lines[0].ts).toBe('string');
        expect(lines[1].type).toBe('asr_segment');
        expect(lines[1].segmentIndex).toBe(3);
        expect(lines[1].rtf).toBe(0.9);
    });

    it('flushes the queued tuning lines before the file is read', async () => {
        const logger = makeLogger();
        const channel = logger.getChannel(AppLogger.TUNING_CHANNEL);
        const tuningLogFile = channel.getFile();
        if (tuningLogFile.exists) {
            tuningLogFile.delete();
        }

        channel.logEvent(new BootTuningEvent('iPad8,10', 'iPadOS', '27.2.1', 5976, false, null));
        await channel.flush();

        const lines = parseLines(await tuningLogFile.text());
        expect(lines).toHaveLength(1);
        expect(lines[0].type).toBe('boot');
    });

    it('resolves flush on a channel without a file', async () => {
        await expect(makeLogger({ isDev: false }).getChannel().flush()).resolves.toBeUndefined();
    });

    it('throws for an unknown channel name', () => {
        expect(() => makeLogger().getChannel('nope')).toThrow(TiroScribeException);
    });

    it('throws when the default channel file is read', () => {
        expect(() => makeLogger().getChannel().getFile()).toThrow(TiroScribeException);
    });

    it('answers the app channel by default and by name, the same instance', () => {
        const logger = makeLogger();

        expect(logger.getChannel()).toBe(logger.getChannel(AppLogger.DEFAULT_CHANNEL));
        expect(logger.getChannel()).toBe(logger.getChannel('app'));
    });

    it('answers the tuning log file in the document directory', () => {
        const tuningLogFile = makeLogger().getChannel(AppLogger.TUNING_CHANNEL).getFile();

        expect(tuningLogFile.name).toBe(AppLogger.TUNING_FILE_NAME);
        expect(tuningLogFile.uri).toContain(AppLogger.TUNING_FILE_NAME);
    });
});

describe('AppLogger app log file', () => {
    beforeEach(() => {
        (ReactNativeBlobUtil.fs.exists as jest.Mock).mockResolvedValue(true);
        jest.spyOn(console, 'log').mockImplementation(() => undefined);
        jest.spyOn(console, 'info').mockImplementation(() => undefined);
        jest.spyOn(console, 'warn').mockImplementation(() => undefined);
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    });

    it('rotates the previous log aside at boot in dev', async () => {
        const logger = makeLogger();
        await logger.getChannel().flush();

        expect(ReactNativeBlobUtil.fs.mv).toHaveBeenCalledWith(APP_LOG_PATH, '/documents/logs/app.previous.log');
        expect(ReactNativeBlobUtil.fs.writeFile).toHaveBeenCalledWith(APP_LOG_PATH, '', 'utf8');
    });

    it('appends every app line to the pullable file in dev', async () => {
        const logger = makeLogger();
        logger.info('scenario ingestion queued', { guest: 'guest-1' });
        await logger.getChannel().flush();

        expect(ReactNativeBlobUtil.fs.appendFile).toHaveBeenCalledWith(
            APP_LOG_PATH,
            expect.stringContaining('scenario ingestion queued'),
            'utf8',
        );
    });

    it('appends the app lines to the pullable file in a scenario build', async () => {
        const logger = makeLogger({ isDev: false, isScenarioMode: true });
        logger.debug('scenario debug line');
        await logger.getChannel().flush();

        expect(ReactNativeBlobUtil.fs.appendFile).toHaveBeenCalledWith(
            APP_LOG_PATH,
            expect.stringContaining('scenario debug line'),
            'utf8',
        );
    });

    it('keeps no log file in a standard release', async () => {
        const logger = makeLogger({ isDev: false, isScenarioMode: false });
        logger.info('not written anywhere');
        await logger.getChannel().flush();

        expect(ReactNativeBlobUtil.fs.appendFile).not.toHaveBeenCalled();
        expect(ReactNativeBlobUtil.fs.writeFile).not.toHaveBeenCalled();
    });

    it('creates the log directory when it is missing', async () => {
        (ReactNativeBlobUtil.fs.exists as jest.Mock).mockResolvedValue(false);
        const logger = makeLogger();
        await logger.getChannel().flush();

        expect(ReactNativeBlobUtil.fs.mkdir).toHaveBeenCalledWith('/documents/logs');
    });
});
