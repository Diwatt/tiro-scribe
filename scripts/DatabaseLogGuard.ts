import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AdbTarget } from './AdbTarget.ts';

const MARKER_FILE_SUFFIX = 'tiro-database-log-guard';
const IOS_LOG_TIMEOUT_MS = 120_000;
/** The killed write of the single SQLite connection, as the native driver
 * words it: the M0 write-queue fix must hold there too, not only in sql.js. */
const FAILED_PATTERNS = [/transaction is already committed/i, /transaction is already rolled back/i];

/**
 * DatabaseLogGuard - fails the suite when the device log carries a killed
 * write during a run. `arm` clears the Android log buffer (or records the
 * host clock for the iOS `log show` window) before the flows; `check` scans
 * and exits 1 on a hit. SUITE_STATUS carries the suite exit code: a failed
 * suite skips the scan and propagates the failure.
 */
class DatabaseLogGuard {
    public static run(platform: string, mode: string): void {
        const suiteStatus = Number(process.env.SUITE_STATUS ?? '0');
        if (platform !== 'android' && platform !== 'ios' || (mode !== 'arm' && mode !== 'check')) {
            throw new Error(`Unknown arguments '${platform} ${mode}'. Usage: node scripts/DatabaseLogGuard.ts android|ios arm|check`);
        }
        if (mode === 'arm') {
            DatabaseLogGuard.arm(platform);
            return;
        }
        if (suiteStatus !== 0) {
            console.log(`[database-log-guard] suite failed with ${suiteStatus}: log scan skipped`);
            process.exitCode = suiteStatus;
            return;
        }
        DatabaseLogGuard.check(platform);
    }

    private static arm(platform: string): void {
        if (platform === 'android') {
            new AdbTarget().host(['logcat', '-c']);
            console.log('[database-log-guard] android: logcat buffer cleared');
            return;
        }
        DatabaseLogGuard.writeMarker({ startedAtMs: Date.now() }, platform);
        console.log('[database-log-guard] ios: log window opened');
    }

    private static check(platform: string): void {
        const log = platform === 'android' ? new AdbTarget().execOut(['logcat', '-d', '-v', 'time']).toString('utf8') : DatabaseLogGuard.iosLog();
        const failures = log
            .split('\n')
            .filter((line) => FAILED_PATTERNS.some((pattern) => pattern.test(line)));
        if (failures.length > 0) {
            console.error('[database-log-guard] DATABASE_WRITE_LOST_IN_LOG: the native driver killed a write during the run');
            for (const failure of failures.slice(0, 10)) {
                console.error(`[database-log-guard] ${failure.trim()}`);
            }
            process.exitCode = 1;
            return;
        }
        console.log('[database-log-guard] no killed write in the device log');
    }

    private static iosLog(): string {
        const markerPath = DatabaseLogGuard.markerPath('ios');
        if (!fs.existsSync(markerPath)) {
            throw new Error('No log window marker: run the arm mode before the flows');
        }
        const startedAtMs = (JSON.parse(fs.readFileSync(markerPath, 'utf8')) as { startedAtMs: number }).startedAtMs;
        const startedAt = DatabaseLogGuard.logShowTimestamp(new Date(startedAtMs - 60_000));

        return execFileSync(
            'xcrun',
            [
                'simctl',
                'spawn',
                'booted',
                'log',
                'show',
                '--start',
                startedAt,
                '--style',
                'compact',
                '--predicate',
                'processImagePath CONTAINS "tiroscribe"',
            ],
            { encoding: 'utf8', timeout: IOS_LOG_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
        );
    }

    /** `log show --start` wants a plain local timestamp. */
    private static logShowTimestamp(date: Date): string {
        const pad = (value: number): string => String(value).padStart(2, '0');

        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    }

    private static writeMarker(marker: { startedAtMs: number }, platform: string): void {
        fs.writeFileSync(DatabaseLogGuard.markerPath(platform), JSON.stringify(marker));
    }

    private static markerPath(platform: string): string {
        return path.join(os.tmpdir(), `${MARKER_FILE_SUFFIX}-${platform}.json`);
    }
}

if (process.argv[1] === import.meta.filename) {
    DatabaseLogGuard.run(process.argv[2] ?? '', process.argv[3] ?? '');
}
