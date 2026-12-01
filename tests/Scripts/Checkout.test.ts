import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Checkout resolves import.meta at load, which the Jest transform cannot run:
// a real Node loads it and answers the paths as JSON.
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const LOAD_CHECKOUT = [
    "import('./scripts/Checkout.ts').then((module) => {",
    '    const paths = {',
    '        root: module.Checkout.ROOT,',
    '        androidDirectory: module.Checkout.ANDROID_DIRECTORY,',
    '        buildStampPath: module.Checkout.BUILD_STAMP_PATH,',
    '        goldenDirectory: module.Checkout.GOLDEN_DIRECTORY,',
    '    };',
    '    console.log(JSON.stringify(paths));',
    '});',
].join('\n');

type CheckoutPaths = {
    readonly root: string;
    readonly androidDirectory: string;
    readonly buildStampPath: string;
    readonly goldenDirectory: string;
};

const loadCheckout = (): CheckoutPaths =>
    JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', LOAD_CHECKOUT], { cwd: PROJECT_ROOT, encoding: 'utf8' }));

describe('Checkout', () => {
    it('resolves the root of the checkout from wherever a script lives', () => {
        const paths = loadCheckout();

        expect(paths.root).toBe(PROJECT_ROOT);
        expect(fs.existsSync(path.join(paths.root, 'package.json'))).toBe(true);
    });

    it('points every path at an existing entry of the checkout', () => {
        const paths = loadCheckout();

        expect(paths.androidDirectory).toBe(path.join(paths.root, 'android'));
        expect(paths.buildStampPath).toBe(path.join(paths.root, 'src/Core/BuildStamp.ts'));
        expect(paths.goldenDirectory).toBe(path.join(paths.root, 'e2e/golden'));
        expect(fs.existsSync(paths.androidDirectory)).toBe(true);
        expect(fs.existsSync(paths.buildStampPath)).toBe(true);
        expect(fs.existsSync(path.join(paths.goldenDirectory, 'extract_w03.json'))).toBe(true);
    });
});
