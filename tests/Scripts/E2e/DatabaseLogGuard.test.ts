import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AdbTarget } from '../../../scripts/AdbTarget';
import { DatabaseLogGuard } from '../../../scripts/E2e/DatabaseLogGuard';

jest.mock('node:child_process', () => ({ execFileSync: jest.fn() }));
jest.mock('../../../scripts/AdbTarget');

const USAGE = 'Usage: node scripts/E2e/DatabaseLogGuard.ts android|ios arm|check';

const execOutMock = AdbTarget.prototype.execOut as unknown as jest.Mock;
const hostMock = AdbTarget.prototype.host as unknown as jest.Mock;
const execFileSyncMock = execFileSync as unknown as jest.Mock;

describe(DatabaseLogGuard, () => {
    let directory: string;

    beforeEach(() => {
        directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tiro-database-log-guard-'));
    });

    afterEach(() => {
        fs.rmSync(directory, { recursive: true, force: true });
        process.exitCode = undefined;
    });

    const useTemporaryMarker = (): void => {
        jest.spyOn(os, 'tmpdir').mockReturnValue(directory);
    };

    it('answers 1 and reports a committed-again transaction found in the Android log', () => {
        execOutMock.mockReturnValue(Buffer.from('I/ReactNativeJS: running\nE/SQLITE: transaction is already committed\n'));
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(DatabaseLogGuard.check('android')).toBe(1);

        expect(error).toHaveBeenCalledWith(
            '[database-log-guard] DATABASE_WRITE_LOST_IN_LOG: the native driver killed a write during the run',
        );
        expect(error).toHaveBeenCalledWith('[database-log-guard] E/SQLITE: transaction is already committed');
    });

    it('answers 1 for a rolled back transaction', () => {
        execOutMock.mockReturnValue(Buffer.from('E/SQLITE: Transaction is already rolled back\n'));
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(DatabaseLogGuard.check('android')).toBe(1);
    });

    it('answers 0 on a clean Android log', () => {
        execOutMock.mockReturnValue(Buffer.from('I/ReactNativeJS: running\n'));
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

        expect(DatabaseLogGuard.check('android')).toBe(0);

        expect(log).toHaveBeenCalledWith('[database-log-guard] no killed write in the device log');
    });

    it('dumps the whole logcat buffer of the device to scan it', () => {
        execOutMock.mockReturnValue(Buffer.from(''));
        jest.spyOn(console, 'log').mockImplementation(() => undefined);

        DatabaseLogGuard.check('android');

        expect(execOutMock).toHaveBeenCalledWith(['logcat', '-d', '-v', 'time']);
    });

    it('clears the logcat buffer when arming Android', () => {
        jest.spyOn(console, 'log').mockImplementation(() => undefined);

        DatabaseLogGuard.arm('android');

        expect(hostMock).toHaveBeenCalledWith(['logcat', '-c']);
    });

    it('opens the iOS log window when arming iOS', () => {
        useTemporaryMarker();
        jest.spyOn(console, 'log').mockImplementation(() => undefined);

        DatabaseLogGuard.arm('ios');

        expect(fs.existsSync(path.join(directory, 'tiro-database-log-guard-ios.json'))).toBe(true);
    });

    it('refuses to check iOS without an armed log window', () => {
        useTemporaryMarker();

        expect(() => DatabaseLogGuard.check('ios')).toThrow('No log window marker: run the arm mode before the flows');
    });

    it('scans the iOS log since one minute before the window opened', () => {
        useTemporaryMarker();
        jest.spyOn(Date, 'now').mockReturnValue(new Date(2026, 0, 2, 3, 4, 5).getTime());
        jest.spyOn(console, 'log').mockImplementation(() => undefined);
        execFileSyncMock.mockReturnValue('');
        DatabaseLogGuard.arm('ios');

        expect(DatabaseLogGuard.check('ios')).toBe(0);

        expect(execFileSyncMock).toHaveBeenCalledWith(
            'xcrun',
            [
                'simctl',
                'spawn',
                'booted',
                'log',
                'show',
                '--start',
                '2026-01-02 03:03:05',
                '--style',
                'compact',
                '--predicate',
                'processImagePath CONTAINS "tiroscribe"',
            ],
            expect.objectContaining({ encoding: 'utf8' }),
        );
    });

    it('reports a killed write of the iOS log', () => {
        useTemporaryMarker();
        jest.spyOn(console, 'log').mockImplementation(() => undefined);
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        execFileSyncMock.mockReturnValue('transaction is already committed\n');
        DatabaseLogGuard.arm('ios');

        expect(DatabaseLogGuard.check('ios')).toBe(1);
    });

    it('refuses unknown arguments on the command line', () => {
        expect(() => DatabaseLogGuard.run('windows', 'arm')).toThrow(`Unknown arguments 'windows arm'. ${USAGE}`);
        expect(() => DatabaseLogGuard.run('android', 'scan')).toThrow(`Unknown arguments 'android scan'. ${USAGE}`);
    });

    it('answers a clean check with the exit code 0 on the command line', () => {
        execOutMock.mockReturnValue(Buffer.from(''));
        jest.spyOn(console, 'log').mockImplementation(() => undefined);

        DatabaseLogGuard.run('android', 'check');

        expect(process.exitCode).toBe(0);
    });

    it('reports a failed check with the exit code 1 on the command line', () => {
        execOutMock.mockReturnValue(Buffer.from('transaction is already committed\n'));
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        DatabaseLogGuard.run('android', 'check');

        expect(process.exitCode).toBe(1);
    });
});
