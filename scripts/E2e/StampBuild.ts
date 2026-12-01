import { execFileSync } from 'node:child_process';
import { BuildStampFile } from './BuildStampFile.ts';

const METRO_RELOAD_URL = 'http://127.0.0.1:8081/reload';

/**
 * StampBuild - writes the HEAD commit into src/Core/BuildStamp.ts so the next Metro
 * bundle carries it, then asks Metro to reload the connected apps: the dev client
 * does not refetch the bundle on a plain relaunch. The verdicts of the suite carry
 * the stamp and scripts/E2e/CheckBundleStamp.ts fails a run that tested an older bundle.
 */
export class StampBuild {
    public static async run(): Promise<void> {
        const head = execFileSync('git', ['rev-parse', 'HEAD'], {
            encoding: 'utf8',
            cwd: import.meta.dirname,
            timeout: 10_000,
        }).trim();
        // Rewritten even when unchanged: the fresh mtime is the suite-start marker CheckBundleStamp reads.
        BuildStampFile.writeCommit(head);
        console.log(`[stamp-build] ${head}`);
        await StampBuild.reloadMetro();
    }

    private static async reloadMetro(): Promise<void> {
        try {
            await fetch(METRO_RELOAD_URL, { method: 'POST', signal: AbortSignal.timeout(5000) });
            console.log('[stamp-build] metro reload requested');
        } catch {
            console.log('[stamp-build] metro reload skipped (metro not reachable)');
        }
    }
}

if (process.argv[1] === import.meta.filename) {
    StampBuild.run();
}
