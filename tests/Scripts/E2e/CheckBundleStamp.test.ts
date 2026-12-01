import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { AdbTarget } from '../../../scripts/AdbTarget';
import { BuildStampFile } from '../../../scripts/E2e/BuildStampFile';
import { CheckBundleStamp } from '../../../scripts/E2e/CheckBundleStamp';

jest.mock('node:child_process', () => ({ execFileSync: jest.fn() }));
jest.mock('../../../scripts/AdbTarget');
jest.mock('../../../scripts/E2e/BuildStampFile', () => ({
    BuildStampFile: { path: '/virtual/src/Core/BuildStamp.ts', readCommit: jest.fn(), reset: jest.fn() },
}));

const HEAD = '0123456789abcdef';
const VERDICT_PATH = 'files/e2e/run-1/verdict.json';
const USAGE = 'Usage: node scripts/E2e/CheckBundleStamp.ts android|ios';
const NO_VERDICT_FAILURE =
    'STALE_BUNDLE: no verdict was written after the stamp — the suite never ran the freshly stamped bundle';

const runAsMock = AdbTarget.prototype.runAs as unknown as jest.Mock;
const execFileSyncMock = execFileSync as unknown as jest.Mock;
const readCommitMock = jest.mocked(BuildStampFile.readCommit);
const resetMock = jest.mocked(BuildStampFile.reset);

const verdict = (stampedWith: string): string => JSON.stringify({ assertions: [{ name: 'buildStamp', detail: stampedWith }] });

// The adb answers of a device holding the given verdicts, all written after the stamp.
const givenAndroidVerdicts = (verdictPaths: readonly string[], stampedWith: string): void => {
    runAsMock.mockImplementation((command: string) => {
        if (command.includes('-exec stat')) {
            return verdictPaths.map(() => '2000').join('\n');
        }
        if (command.startsWith('cat ')) {
            return verdict(stampedWith);
        }

        return verdictPaths.join('\n');
    });
};

describe(CheckBundleStamp, () => {
    beforeEach(() => {
        execFileSyncMock.mockReturnValue(`${HEAD}\n`);
        jest.spyOn(fs, 'statSync').mockReturnValue({ mtimeMs: 1000 } as fs.Stats);
        readCommitMock.mockReturnValue(HEAD);
    });

    afterEach(() => {
        process.exitCode = undefined;
    });

    it('answers 0 when the Android verdicts after the stamp carry HEAD', () => {
        givenAndroidVerdicts([VERDICT_PATH], HEAD);
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('android')).toBe(0);

        expect(log).toHaveBeenCalledWith(`[check-bundle-stamp] 1 verdict(s) stamped ${HEAD}`);
    });

    it('answers 1 when an Android verdict carries another commit', () => {
        givenAndroidVerdicts([VERDICT_PATH], 'zzzz');
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('android')).toBe(1);

        expect(error).toHaveBeenCalledWith(`STALE_BUNDLE: ${VERDICT_PATH} was stamped 'zzzz', expected '${HEAD}'`);
    });

    it('answers 1 when an Android verdict carries no stamp assertion', () => {
        runAsMock.mockImplementation((command: string) => {
            if (command.includes('-exec stat')) {
                return '2000';
            }
            if (command.startsWith('cat ')) {
                return JSON.stringify({ assertions: [{ name: 'other', detail: 'x' }] });
            }

            return VERDICT_PATH;
        });
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('android')).toBe(1);
    });

    it('answers 1 when no verdict was written after the stamp', () => {
        givenAndroidVerdicts([], HEAD);
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('android')).toBe(1);

        expect(error).toHaveBeenCalledWith(NO_VERDICT_FAILURE);
    });

    it('ignores the verdicts written before the stamp', () => {
        jest.spyOn(fs, 'statSync').mockReturnValue({ mtimeMs: 3_600_000 } as fs.Stats);
        runAsMock.mockImplementation((command: string) => {
            if (command.includes('-exec stat')) {
                return '1';
            }

            return VERDICT_PATH;
        });
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('android')).toBe(1);

        expect(error).toHaveBeenCalledWith(NO_VERDICT_FAILURE);
    });

    it('answers 1 when the stamp file does not carry HEAD', () => {
        readCommitMock.mockReturnValue('');
        givenAndroidVerdicts([VERDICT_PATH], HEAD);
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('android')).toBe(1);

        expect(error).toHaveBeenCalledWith(`STALE_BUNDLE: src/Core/BuildStamp.ts does not carry HEAD '${HEAD}'`);
    });

    it('answers 0 when the iOS verdicts after the stamp carry HEAD', () => {
        execFileSyncMock.mockImplementation((command: string) => (command === 'git' ? `${HEAD}\n` : '/container\n'));
        jest.spyOn(fs, 'existsSync').mockReturnValue(true);
        jest.spyOn(fs, 'readdirSync').mockReturnValue(['run-1'] as never);
        jest.spyOn(fs, 'readFileSync').mockReturnValue(verdict(HEAD));
        jest.spyOn(console, 'log').mockImplementation(() => undefined);

        expect(CheckBundleStamp.check('ios')).toBe(0);
    });

    it('throws on an unknown platform', () => {
        expect(() => CheckBundleStamp.check('windows')).toThrow(`Unknown platform 'windows'. ${USAGE}`);
    });

    it('answers the check through the exit code of the command line and resets the stamp', () => {
        givenAndroidVerdicts([VERDICT_PATH], HEAD);
        jest.spyOn(console, 'log').mockImplementation(() => undefined);

        CheckBundleStamp.run('android');

        expect(process.exitCode).toBe(0);
        expect(resetMock).toHaveBeenCalled();
    });

    it('reports a failure through the exit code of the command line and resets the stamp', () => {
        givenAndroidVerdicts([], HEAD);
        jest.spyOn(console, 'error').mockImplementation(() => undefined);

        CheckBundleStamp.run('android');

        expect(process.exitCode).toBe(1);
        expect(resetMock).toHaveBeenCalled();
    });

    it('resets the stamp even when the check of the command line throws', () => {
        expect(() => CheckBundleStamp.run('windows')).toThrow(`Unknown platform 'windows'. ${USAGE}`);

        expect(resetMock).toHaveBeenCalled();
    });
});
