import fs from 'node:fs';
import path from 'node:path';
import { Checkout } from '../Checkout.ts';
import { HeavyTask } from '../HeavyTask.ts';

const OUTPUT_DIRECTORY = '.release-proof';
const FORBIDDEN_MARKERS = [
    'hidden-by-e2e',
    'e2e-reference',
    'e2e_reference_w03',
    'podcast_extract_w03',
    'E2E pipeline',
    'fake device state',
    'dev-overlay',
    'DevOverlay',
    'DevConsoleLauncher',
    'dev-console-launcher',
    'overlay-wait-reason',
    'overlay-pill',
    'turbo_encode_xnnpack',
    // the storybook runtime's select-story channel event: any @storybook/react-native
    // module reaching the bundle carries this string literal (minification-proof)
    'select-story-sync',
];

const cleanupOutputDirectory = (): void => {
    fs.rmSync(OUTPUT_DIRECTORY, { recursive: true, force: true });
};

/**
 * ReleaseBundleProof - proves no dev tooling ships in the release JS bundle:
 * it exports the app with Metro's release build (dev console route stubbed,
 * the DevConsole graph dead-code eliminated) and asserts the e2e markers are
 * absent from every emitted bundle. A hit means the dev gate broke.
 */
class ReleaseBundleProof {
    private static readonly EXPORT_MEMORY_PERCENT = 40;

    public async run(): Promise<void> {
        await this.exportReleaseBundle();
        const bundlePaths = this.bundlePathsOf(OUTPUT_DIRECTORY);
        if (bundlePaths.length === 0) {
            throw new Error(`The release export produced no bundle under ${OUTPUT_DIRECTORY}`);
        }

        const hits = ReleaseBundleProof.forbiddenMarkersOf(bundlePaths);
        if (hits.length > 0) {
            throw new Error(`Dev tooling leaked into the release bundle: ${hits.join(', ')}`);
        }
        console.log(
            `✅ Bundle proof OK: ${bundlePaths.length} release bundle(s) scanned, none of the ` +
                `${FORBIDDEN_MARKERS.length} dev markers found`,
        );
    }

    private async exportReleaseBundle(): Promise<void> {
        cleanupOutputDirectory();
        // no --dev flag: expo export always builds a production bundle, passing
        // --dev makes the flag truthy-string and produces a dev bundle instead
        const status = await new HeavyTask('release-bundle-proof', ReleaseBundleProof.EXPORT_MEMORY_PERCENT).run(() =>
            HeavyTask.exec('pnpm', ['exec', 'expo', 'export', '--platform', 'android', '--output-dir', OUTPUT_DIRECTORY], {
                cwd: Checkout.ROOT,
            }),
        );
        if (status !== 0) {
            throw new Error(`expo export (release) failed with status ${status}`);
        }
    }

    private bundlePathsOf(directory: string): string[] {
        const bundles: string[] = [];
        const visit = (current: string): void => {
            for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
                const entryPath = path.join(current, entry.name);
                if (entry.isDirectory()) {
                    visit(entryPath);
                } else if (entry.name.endsWith('.hbc') || entry.name.endsWith('.js')) {
                    bundles.push(entryPath);
                }
            }
        };
        visit(directory);

        return bundles;
    }

    private static forbiddenMarkersOf(bundlePaths: readonly string[]): string[] {
        const hits: string[] = [];
        for (const bundlePath of bundlePaths) {
            const content = fs.readFileSync(bundlePath, 'latin1');
            for (const marker of FORBIDDEN_MARKERS) {
                if (content.includes(marker)) {
                    hits.push(`${marker} in ${path.basename(bundlePath)}`);
                }
            }
        }

        return hits;
    }
}

if (process.argv[1] === import.meta.filename) {
    new ReleaseBundleProof()
        .run()
        .then(() => {
            cleanupOutputDirectory();
            process.exit(0);
        })
        .catch((error: Error) => {
            cleanupOutputDirectory();
            console.error(error.message);
            process.exit(1);
        });
}
