import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AdbTarget } from './AdbTarget.ts';

const GOLDEN_SOURCE_PATH = path.resolve(import.meta.dirname, '../e2e/golden/extract_w03.json');
const GOLDEN_FILE_NAME = 'e2e_reference_w03.json';
const ANDROID_REFERENCE_DIR = 'files/e2e-reference';
const DEVICE_TMP_PATH = `/data/local/tmp/${GOLDEN_FILE_NAME}`;
const PACKAGE_ID = 'com.tiroscribe.app';
const IOS_REFERENCE_RELATIVE_PATH = path.join('Documents', 'e2e-reference', GOLDEN_FILE_NAME);

/**
 * PushGolden - copies the versioned golden reference into the app container of
 * one platform, so the scenarios on Android and iOS compare against the same
 * file: e2e:android and e2e:ios run it before the suite. The container data
 * directory of the simulator is resolved per call: a rebuild can recreate it.
 */
class PushGolden {
    public static run(platform: string): void {
        if (platform === 'android') {
            PushGolden.pushAndroid();
            return;
        }
        if (platform === 'ios') {
            PushGolden.pushIos();
            return;
        }
        throw new Error(`Unknown platform '${platform}'. Usage: node scripts/PushGolden.ts android|ios`);
    }

    private static pushAndroid(): void {
        const adb = new AdbTarget();
        adb.host(['push', GOLDEN_SOURCE_PATH, DEVICE_TMP_PATH]);
        adb.runAsShell(`mkdir -p '${ANDROID_REFERENCE_DIR}' && cp '${DEVICE_TMP_PATH}' '${ANDROID_REFERENCE_DIR}/${GOLDEN_FILE_NAME}'`);
        const sha256 = adb.runAs(`sha256sum '${ANDROID_REFERENCE_DIR}/${GOLDEN_FILE_NAME}'`).trim();
        console.log(`[push-golden] android: ${sha256}`);
    }

    private static pushIos(): void {
        const container = execFileSync('xcrun', ['simctl', 'get_app_container', 'booted', PACKAGE_ID, 'data'], {
            encoding: 'utf8',
            timeout: 20000,
        }).trim();
        const referencePath = path.join(container, IOS_REFERENCE_RELATIVE_PATH);
        fs.mkdirSync(path.dirname(referencePath), { recursive: true });
        fs.copyFileSync(GOLDEN_SOURCE_PATH, referencePath);
        console.log(`[push-golden] ios: ${referencePath}`);
    }
}

if (process.argv[1] === import.meta.filename) {
    PushGolden.run(process.argv[2] ?? '');
}
