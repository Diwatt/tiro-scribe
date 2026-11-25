import fs from 'node:fs';
import path from 'node:path';

const BUILD_STAMP_PATH = path.resolve(import.meta.dirname, '../src/Core/BuildStamp.ts');
const COMMIT_LINE_PATTERN = /public static readonly COMMIT = '([^']*)';/;

/**
 * BuildStampFile - reads and rewrites the COMMIT constant of src/Core/BuildStamp.ts.
 * StampBuild writes the HEAD commit before a suite (its fresh mtime marks the suite
 * start), CheckBundleStamp verifies the verdicts then resets it to empty.
 */
export class BuildStampFile {
    public static get path(): string {
        return BUILD_STAMP_PATH;
    }

    public static readCommit(): string {
        return BuildStampFile.commitOrThrow(fs.readFileSync(BUILD_STAMP_PATH, 'utf8'));
    }

    public static writeCommit(commit: string): void {
        if (BuildStampFile.readCommit() === commit) {
            return;
        }
        const source = fs.readFileSync(BUILD_STAMP_PATH, 'utf8');
        const next = source.replace(COMMIT_LINE_PATTERN, `public static readonly COMMIT = '${commit}';`);
        if (next === source) {
            throw new Error(`src/Core/BuildStamp.ts is missing its COMMIT constant: ${BUILD_STAMP_PATH}`);
        }
        fs.writeFileSync(BUILD_STAMP_PATH, next);
    }

    public static reset(): void {
        BuildStampFile.writeCommit('');
    }

    private static commitOrThrow(source: string): string {
        const match = source.match(COMMIT_LINE_PATTERN);
        if (match == null) {
            throw new Error(`src/Core/BuildStamp.ts is missing its COMMIT constant: ${BUILD_STAMP_PATH}`);
        }

        return match[1];
    }
}
