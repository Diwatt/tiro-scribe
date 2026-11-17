import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const SDK_ADB = path.join(os.homedir(), 'Library/Android/sdk', 'platform-tools/adb');
const PACKAGE_ID = 'com.tiroscribe.app';
const COMMAND_TIMEOUT_MS = 20000;
const EXEC_OUT_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

/**
 * AdbTarget - a resolved adb endpoint: binary path (PATH first, Android SDK
 * fallback) plus exactly one connected device serial. Every device interaction
 * of the developer doctor goes through this class so the doctor never sends an
 * un-scoped adb command to the wrong device.
 */
export class AdbTarget {
    private readonly _adbPath: string;
    private readonly _serial: string;

    public constructor(serial?: string) {
        this._adbPath = AdbTarget.resolveBinary();
        this._serial = serial ?? AdbTarget.resolveSerial(this._adbPath);
    }

    public static listSerials(): string[] {
        const adbPath = this.resolveBinary();
        return this.parseSerials(execFileSync(adbPath, ['devices'], { encoding: 'utf8' }));
    }

    public get serial(): string {
        return this._serial;
    }

    /** Runs one device command. The command string is sent as-is to the device shell. */
    public shell(command: string): string {
        return execFileSync(this._adbPath, ['-s', this._serial, 'shell', command], {
            encoding: 'utf8',
            timeout: COMMAND_TIMEOUT_MS,
        });
    }

    public shellSoft(command: string): string {
        try {
            return this.shell(command);
        } catch (error) {
            const failure = error as { stdout?: string; stderr?: string };
            return [failure.stdout, failure.stderr].filter(Boolean).join('\n');
        }
    }

    public runAs(command: string): string {
        return this.shell(`run-as ${PACKAGE_ID} ${command}`);
    }

    public runAsSoft(command: string): string {
        return this.shellSoft(`run-as ${PACKAGE_ID} ${command}`);
    }

    /** Device shell command with host-independent quoting: sh -c '<cmd>'. */
    public runAsShell(quotedCommand: string): string {
        return this.shell(`run-as ${PACKAGE_ID} sh -c '${quotedCommand}'`);
    }

    /** Host-side adb subcommand (no device shell): reverse --list, install, etc. */
    public host(args: string[]): string {
        return execFileSync(this._adbPath, ['-s', this._serial, ...args], {
            encoding: 'utf8',
            timeout: COMMAND_TIMEOUT_MS,
        });
    }

    /** Binary-safe host-side capture (screencap, run-as cat). */
    public execOut(args: string[]): Buffer {
        return execFileSync(this._adbPath, ['-s', this._serial, 'exec-out', ...args], {
            timeout: COMMAND_TIMEOUT_MS,
            maxBuffer: EXEC_OUT_MAX_BUFFER_BYTES,
        });
    }

    private static parseSerials(devicesOutput: string): string[] {
        return devicesOutput
            .split('\n')
            .filter((line) => line.endsWith('\tdevice'))
            .map((line) => line.split('\t')[0]);
    }

    private static resolveBinary(): string {
        try {
            execFileSync('adb', ['version'], { stdio: 'ignore' });
            return 'adb';
        } catch {
            return SDK_ADB;
        }
    }

    private static resolveSerial(adbPath: string): string {
        const serials = this.parseSerials(execFileSync(adbPath, ['devices'], { encoding: 'utf8' }));
        if (serials.length === 1) {
            return serials[0];
        }
        if (serials.length > 1) {
            const fromEnvironment = process.env.ANDROID_SERIAL;
            if (fromEnvironment && serials.includes(fromEnvironment)) {
                return fromEnvironment;
            }
            throw new Error(`Multiple devices connected (${serials.join(', ')}). Set ANDROID_SERIAL or pass a serial.`);
        }
        throw new Error('No device connected. Connect the Pixel (USB, hotspot off) or boot the AVD, then retry.');
    }
}
