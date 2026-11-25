import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { AdbTarget } from './AdbTarget.ts';
import { BuildStampFile } from './BuildStampFile.ts';

const RUNS_ROOT_ANDROID = 'files/e2e';
const RUNS_ROOT_IOS = path.join('Documents', 'e2e');
const PACKAGE_ID = 'com.tiroscribe.app';
const VERDICT_FILE_NAME = 'verdict.json';
const BUILD_STAMP_ASSERTION_NAME = 'buildStamp';
const CLOCK_TOLERANCE_MS = 60_000;
const GIT_TIMEOUT_MS = 10_000;
const SIMCTL_TIMEOUT_MS = 20_000;

const VERDICT_SCHEMA = z.object({
    assertions: z.array(z.object({ name: z.string(), detail: z.string() })),
});

/**
 * CheckBundleStamp - fails the suite (exit 1, STALE_BUNDLE) when the verdicts written
 * after the stamp do not carry the HEAD commit: they were produced by an older bundle
 * the dev client kept without reloading. SUITE_STATUS carries the suite exit code: a
 * failed suite skips the check, and the stamp is reset to empty in every case.
 */
class CheckBundleStamp {
    public static run(platform: string): void {
        const suiteStatus = Number(process.env.SUITE_STATUS ?? '0');
        try {
            if (platform !== 'android' && platform !== 'ios') {
                throw new Error(`Unknown platform '${platform}'. Usage: node scripts/CheckBundleStamp.ts android|ios`);
            }
            if (suiteStatus !== 0) {
                console.log(`[check-bundle-stamp] suite failed with ${suiteStatus}: stamp check skipped`);
                process.exitCode = suiteStatus;
                return;
            }
            CheckBundleStamp.check(platform);
        } finally {
            BuildStampFile.reset();
        }
    }

    private static check(platform: string): void {
        const head = CheckBundleStamp.gitHead();
        const stampSinceMs = fs.statSync(BuildStampFile.path).mtimeMs;
        const failures: string[] = [];
        if (BuildStampFile.readCommit() !== head) {
            failures.push(`STALE_BUNDLE: src/Core/BuildStamp.ts does not carry HEAD '${head}'`);
        }
        const verdictPaths =
            platform === 'android' ? CheckBundleStamp.androidVerdicts(stampSinceMs) : CheckBundleStamp.iosVerdicts(stampSinceMs);
        if (verdictPaths.length === 0) {
            failures.push('STALE_BUNDLE: no verdict was written after the stamp — the suite never ran the freshly stamped bundle');
        }
        for (const verdictPath of verdictPaths) {
            const stamped = CheckBundleStamp.verdictCommit(verdictPath, platform);
            if (stamped !== head) {
                failures.push(`STALE_BUNDLE: ${verdictPath} was stamped '${stamped ?? 'nothing'}', expected '${head}'`);
            }
        }
        if (failures.length > 0) {
            for (const failure of failures) {
                console.error(failure);
            }
            process.exitCode = 1;
            return;
        }
        console.log(`[check-bundle-stamp] ${verdictPaths.length} verdict(s) stamped ${head}`);
    }

    private static gitHead(): string {
        return execFileSync('git', ['rev-parse', 'HEAD'], {
            encoding: 'utf8',
            cwd: import.meta.dirname,
            timeout: GIT_TIMEOUT_MS,
        }).trim();
    }

    /** The verdicts of runs written after the suite stamp: the device clock tracks the
     * host clock (verified within seconds on the AVD), so host mtimes compare directly. */
    private static androidVerdicts(stampSinceMs: number): string[] {
        const adb = new AdbTarget();
        const findArguments = `find '${RUNS_ROOT_ANDROID}' -maxdepth 2 -name '${VERDICT_FILE_NAME}'`;
        const verdictPaths = adb
            .runAs(findArguments)
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        if (verdictPaths.length === 0) {
            return [];
        }
        const epochs = adb
            .runAs(`${findArguments} -exec stat -c %Y {} +`)
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .map(Number);
        if (epochs.length !== verdictPaths.length || epochs.some((epoch) => !Number.isFinite(epoch))) {
            throw new Error(`Unreadable verdict timestamps on device: ${epochs.length} epochs for ${verdictPaths.length} verdicts`);
        }
        const sinceSeconds = (stampSinceMs - CLOCK_TOLERANCE_MS) / 1000;
        return verdictPaths.filter((_, index) => epochs[index] >= sinceSeconds);
    }

    private static iosVerdicts(stampSinceMs: number): string[] {
        const container = execFileSync('xcrun', ['simctl', 'get_app_container', 'booted', PACKAGE_ID, 'data'], {
            encoding: 'utf8',
            timeout: SIMCTL_TIMEOUT_MS,
        }).trim();
        const runsRoot = path.join(container, RUNS_ROOT_IOS);
        if (!fs.existsSync(runsRoot)) {
            return [];
        }
        return fs
            .readdirSync(runsRoot)
            .map((runId) => path.join(runsRoot, runId, VERDICT_FILE_NAME))
            .filter((verdictPath) => {
                try {
                    return fs.statSync(verdictPath).mtimeMs >= stampSinceMs - CLOCK_TOLERANCE_MS;
                } catch {
                    return false;
                }
            });
    }

    private static verdictCommit(verdictPath: string, platform: string): string | null {
        const content =
            platform === 'android' ? new AdbTarget().runAs(`cat '${verdictPath}'`) : fs.readFileSync(verdictPath, 'utf8');
        const parsed = VERDICT_SCHEMA.safeParse(JSON.parse(content));
        if (!parsed.success) {
            return null;
        }
        const assertion = parsed.data.assertions.find((row) => row.name === BUILD_STAMP_ASSERTION_NAME);

        return assertion?.detail ?? null;
    }
}

if (process.argv[1] === import.meta.filename) {
    CheckBundleStamp.run(process.argv[2] ?? '');
}
