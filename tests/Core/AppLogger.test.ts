// The gate's global mock replaces the module: restore the real one so the
// tuning channel runs against jest-expo's in-memory filesystem.
jest.mock('expo-file-system', () => jest.requireActual('expo-file-system'));

// The global setup mocks react-native-logs away: restore the real logger
// so the file transport under test actually writes.
jest.unmock('react-native-logs');

import type { File } from 'expo-file-system';
import { AppConfig } from '@/Core/AppConfig';
import { AppLogger } from '@/Core/AppLogger';
import { TiroScribeException } from '@/Exception';
import { AsrSegmentTuningEvent } from '@/Pipeline/TuningLog/Value/AsrSegmentTuningEvent';
import { BootTuningEvent } from '@/Pipeline/TuningLog/Value/BootTuningEvent';

const makeLogger = (): AppLogger => new AppLogger({ isDev: true } as unknown as AppConfig);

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
            new AsrSegmentTuningEvent('enc-1', 3, true, 20_000, 18_000, 0.9, false, 'nominal', null, false, true, 0.9, 3000, 0.1, 0),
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
        await expect(makeLogger().getChannel().flush()).resolves.toBeUndefined();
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
