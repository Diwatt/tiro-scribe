import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Checkout } from '../Checkout.ts';
import { AdbTarget } from '../AdbTarget.ts';

const GOLDEN_DIR = Checkout.GOLDEN_DIRECTORY;
const GOLDEN_SOURCE_PATH = path.join(GOLDEN_DIR, 'extract_w03.json');
const GOLDEN_TEXT_SOURCE_BY_PLATFORM: Record<string, string> = {
    android: path.join(GOLDEN_DIR, 'extract_w03.text.android.json'),
    // the pixel target shares the android transcript golden (same ASR bundle)
    pixel: path.join(GOLDEN_DIR, 'extract_w03.text.android.json'),
    ios: path.join(GOLDEN_DIR, 'extract_w03.text.ios-simulator.json'),
};
const TRUTH_SOURCE_PATH = path.join(GOLDEN_DIR, 'extract_w03.truth.json');
const GOLDEN_FILE_NAME = 'e2e_reference_w03.json';
const GOLDEN_TEXT_FILE_NAME = 'e2e_reference_w03.text.json';
const TRUTH_FILE_NAME = 'e2e_reference_w03.truth.json';
const ANDROID_REFERENCE_DIR = 'files/e2e-reference';
const PACKAGE_ID = 'com.tiroscribe.app';
const IOS_REFERENCE_RELATIVE_DIR = path.join('Documents', 'e2e-reference');

/**
 * PushGolden - copies the versioned golden artifacts into the app container of
 * one platform, so the scenarios compare against the same files: the common
 * bounds golden every platform shares, the transcript golden of that platform
 * and the human truth of the quality guard. E2eCommand runs it before a scenario
 * run. The container data directory of the simulator is resolved per call: a
 * rebuild can recreate it.
 */
export class PushGolden {
    public static run(platform: string): void {
        if (platform === 'android' || platform === 'pixel') {
            PushGolden.pushAndroid(platform);
            return;
        }
        if (platform === 'ios') {
            PushGolden.pushIos(platform);
            return;
        }
        throw new Error(`Unknown platform '${platform}'. Usage: node scripts/E2e/PushGolden.ts android|pixel|ios`);
    }

    private static sourceByDeviceName(platform: string): Map<string, string> {
        const textSource = GOLDEN_TEXT_SOURCE_BY_PLATFORM[platform];
        if (textSource === undefined) {
            throw new Error(`No text golden for platform '${platform}'`);
        }

        return new Map([
            [GOLDEN_FILE_NAME, GOLDEN_SOURCE_PATH],
            [GOLDEN_TEXT_FILE_NAME, textSource],
            [TRUTH_FILE_NAME, TRUTH_SOURCE_PATH],
        ]);
    }

    private static pushAndroid(platform: string): void {
        const adb = new AdbTarget();
        for (const [deviceName, sourcePath] of PushGolden.sourceByDeviceName(platform)) {
            const devicePath = `${ANDROID_REFERENCE_DIR}/${deviceName}`;
            adb.host(['push', sourcePath, `/data/local/tmp/${deviceName}`]);
            adb.runAsShell(`mkdir -p '${ANDROID_REFERENCE_DIR}' && cp '/data/local/tmp/${deviceName}' '${devicePath}'`);
            const sha256 = adb.runAs(`sha256sum '${devicePath}'`).trim();
            console.log(`[push-golden] ${platform}: ${sha256}`);
        }
    }

    private static pushIos(platform: string): void {
        const container = execFileSync('xcrun', ['simctl', 'get_app_container', 'booted', PACKAGE_ID, 'data'], {
            encoding: 'utf8',
            timeout: 20000,
        }).trim();
        for (const [deviceName, sourcePath] of PushGolden.sourceByDeviceName(platform)) {
            const devicePath = path.join(container, IOS_REFERENCE_RELATIVE_DIR, deviceName);
            fs.mkdirSync(path.dirname(devicePath), { recursive: true });
            fs.copyFileSync(sourcePath, devicePath);
            console.log(`[push-golden] ios: ${devicePath}`);
        }
    }
}

if (process.argv[1] === import.meta.filename) {
    PushGolden.run(process.argv[2] ?? '');
}
