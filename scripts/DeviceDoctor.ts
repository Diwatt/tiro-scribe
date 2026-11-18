import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AdbTarget } from './AdbTarget.ts';

const METRO_STATUS_URL = 'http://localhost:8081/status';
const METRO_FIX = 'pnpm start';
const EXPECTED_ABI = 'arm64-v8a';
const PACKAGE_ID = 'com.tiroscribe.app';
const KEYFILE_PATH = 'files/SQLite/keyfile.json';
const MODEL_FILE = 'turbo_state_xnnpack_8da8w-v2.pte';
const GENERATION_CONFIG_FILE = 'generation_config.json';
const ADDED_TOKENS_FILE = 'added_tokens.json';
const RESULTS_FILE = 'free_decode_v3_results.json';
const OUTPUT_DIRECTORY = '.tmp-bench';
const BENCH_BATTERY_MAX_CELSIUS = 30;
const BENCH_COOL_POLL_INTERVAL_MS = 30_000;
const BENCH_COOL_TIMEOUT_MS = 15 * 60_000;
const LOGCAT_POOL_LINE_LIMIT = 20;
const THERMAL_LINE_LIMIT = 8;
const MAC_FREE_MEMORY_PATTERN = /free percentage:\s*(\d+)%/;
const PID_PATTERN = /^\d+$/;

interface CheckResult {
    readonly name: string;
    readonly isOk: boolean;
    readonly isBlocking: boolean;
    readonly detail: string;
    readonly fix?: string;
}

/**
 * DeviceDoctor - bench plumbing the Argent MCP does not cover: environment
 * report, process memory, thermal state, threadpool diagnostic and bench
 * result retrieval. All device UI interaction (taps, typing, screenshots,
 * app restart) goes through the Argent MCP tools instead - this script never
 * duplicates them.
 */
class DeviceDoctor {
    public async run(args: readonly string[]): Promise<number> {
        const subcommand = args[0] ?? 'report';
        switch (subcommand) {
            case 'report':
                return this.report();
            case 'mem':
                return this.mem();
            case 'thermal':
                return this.thermal();
            case 'cool':
                return this.cool(Number(args[1] ?? BENCH_BATTERY_MAX_CELSIUS));
            case 'pool':
                return this.pool();
            case 'card':
                return this.card(this.requiredArgument(args[1], 'card <dir>'));
            case 'pull':
                return this.pull(this.requiredArgument(args[1], 'pull <dir>'));
            case 'help':
            case '--help':
            case '-h':
                this.printHelp();
                return 0;
            default:
                console.error(`unknown subcommand '${subcommand}'`);
                this.printHelp();
                return 2;
        }
    }

    private async report(): Promise<number> {
        const checks: CheckResult[] = [this.macMemoryCheck(), await this.metroCheck()];
        const serials = AdbTarget.listSerials();
        if (serials.length === 0) {
            checks.push({
                name: 'device',
                isOk: false,
                isBlocking: true,
                detail: 'none connected',
                fix: 'connect the Pixel (USB, hotspot off) or boot the AVD via Argent',
            });
        } else {
            const adb = new AdbTarget();
            checks.push(...this.deviceChecks(adb));
        }
        this.printChecks(checks);
        return this.printVerdict(checks);
    }

    private macMemoryCheck(): CheckResult {
        const output = execFileSync('memory_pressure', { encoding: 'utf8' });
        const match = MAC_FREE_MEMORY_PATTERN.exec(output);
        if (!match) {
            return { name: 'mac memory', isOk: false, isBlocking: false, detail: 'memory_pressure output unreadable' };
        }
        const freePercent = Number(match[1]);
        return {
            name: 'mac memory',
            isOk: freePercent >= 35,
            isBlocking: false,
            detail: `${freePercent}% free (heavy-task floor 35%)`,
            fix: 'close heavy apps / stray Node before any heavy task',
        };
    }

    private async metroCheck(): Promise<CheckResult> {
        try {
            const response = await fetch(METRO_STATUS_URL, { signal: AbortSignal.timeout(2500) });
            const body = await response.text();
            const isRunning = body.includes('packager-status:running');
            return {
                name: 'metro',
                isOk: isRunning,
                isBlocking: false,
                detail: isRunning ? 'running on :8081' : `unexpected status body on :8081 (${body.trim()})`,
                fix: METRO_FIX,
            };
        } catch {
            return { name: 'metro', isOk: false, isBlocking: false, detail: 'not responding on :8081', fix: METRO_FIX };
        }
    }

    private deviceChecks(adb: AdbTarget): CheckResult[] {
        return [
            this.abiCheck(adb),
            this.installCheck(adb),
            this.runningCheck(adb),
            this.reverseCheck(adb),
            this.keyfileCheck(adb),
            this.modelsCheck(adb),
            this.processMemoryCheck(adb),
            this.batteryCheck(adb),
            this.thermalCheck(adb),
            this.poolCheck(adb),
        ];
    }

    private abiCheck(adb: AdbTarget): CheckResult {
        const abi = adb.shell('getprop ro.product.cpu.abi').trim();
        return {
            name: 'abi',
            isOk: abi === EXPECTED_ABI,
            isBlocking: abi !== EXPECTED_ABI,
            detail: abi,
            fix: `only ${EXPECTED_ABI} is built — use the Pixel 8 AVD or the arm64 device`,
        };
    }

    private installCheck(adb: AdbTarget): CheckResult {
        const output = adb.shellSoft(`pm path ${PACKAGE_ID}`);
        const apkPath = output
            .split('\n')
            .map((line) => line.replace(/^package:/, '').trim())
            .find((line) => line.endsWith('.apk'));
        return {
            name: 'app install',
            isOk: Boolean(apkPath),
            isBlocking: !apkPath,
            detail: apkPath ?? 'not installed',
            fix: 'install the debug build (pnpm android:dev when no emulator is running)',
        };
    }

    private runningCheck(adb: AdbTarget): CheckResult {
        const pid = adb.shellSoft(`pidof ${PACKAGE_ID}`).trim();
        return {
            name: 'app running',
            isOk: PID_PATTERN.test(pid),
            isBlocking: !PID_PATTERN.test(pid),
            detail: pid ? `pid ${pid}` : 'not running',
            fix: 'restart the app (Argent restart-app, or launch it by hand)',
        };
    }

    private reverseCheck(adb: AdbTarget): CheckResult {
        const output = adb.host(['reverse', '--list']).trim();
        const hasMetro = output.split('\n').some((line) => line.includes('tcp:8081'));
        return {
            name: 'reverse 8081',
            isOk: hasMetro,
            isBlocking: !hasMetro,
            detail: output || 'empty',
            fix: 'adb reverse tcp:8081 tcp:8081',
        };
    }

    private keyfileCheck(adb: AdbTarget): CheckResult {
        const output = adb.runAsSoft(`ls ${KEYFILE_PATH}`);
        const isPresent = output.includes('keyfile.json') && !output.includes('No such file');
        return {
            name: 'vault keyfile',
            isOk: isPresent,
            isBlocking: !isPresent,
            detail: isPresent ? KEYFILE_PATH : 'missing',
            fix: 'onboarding not completed on this device (vault key missing)',
        };
    }

    private modelsCheck(adb: AdbTarget): CheckResult {
        const listing = adb.runAsSoft('ls files/');
        const lines = listing.split('\n').map((line) => line.trim()).filter(Boolean);
        const required = [MODEL_FILE, GENERATION_CONFIG_FILE, ADDED_TOKENS_FILE];
        const missing = required.filter((file) => !lines.includes(file));
        const fixtureDirectories = lines.filter((line) => line.includes('window'));
        const isOk = missing.length === 0;
        const details = [`models ${isOk ? 'all present' : `missing: ${missing.join(', ')}`}`];
        if (fixtureDirectories.length > 0) {
            details.push(`fixtures: ${fixtureDirectories.join(', ')}`);
        }
        return {
            name: 'asr assets',
            isOk,
            isBlocking: !isOk,
            detail: details.join(' | '),
            fix: 'push the model files and bench fixtures to files/ on the device',
        };
    }

    private processMemoryCheck(adb: AdbTarget): CheckResult {
        const pid = adb.shellSoft(`pidof ${PACKAGE_ID}`).trim();
        if (!PID_PATTERN.test(pid)) {
            return { name: 'process memory', isOk: false, isBlocking: false, detail: 'app not running' };
        }
        const status = adb.runAsShell(`cat /proc/${pid}/status`);
        const lines = status
            .split('\n')
            .filter((line) => /^(VmRSS|VmHWM|Threads)/.test(line))
            .map((line) => line.trim());
        return {
            name: 'process memory',
            isOk: lines.length > 0,
            isBlocking: false,
            detail: lines.join(' | ') || 'status unreadable (app not running)',
            fix: 'read again right after a fresh app start for a clean VmHWM',
        };
    }

    private batteryCelsius(adb: AdbTarget): number | null {
        const output = adb.shellSoft('dumpsys battery');
        const match = /temperature:\s*(\d+)/.exec(output);
        return match ? Number(match[1]) / 10 : null;
    }

    private batteryCheck(adb: AdbTarget): CheckResult {
        const celsius = this.batteryCelsius(adb);
        if (celsius == null) {
            return { name: 'battery temp', isOk: false, isBlocking: false, detail: 'unreadable' };
        }
        const isCool = celsius < BENCH_BATTERY_MAX_CELSIUS;
        return {
            name: 'battery temp',
            isOk: isCool,
            isBlocking: false,
            detail: `${celsius.toFixed(1)}°C (bench start threshold < ${BENCH_BATTERY_MAX_CELSIUS}°C)`,
            fix: 'let the phone cool before a bench run',
        };
    }

    private thermalCheck(adb: AdbTarget): CheckResult {
        const lines = adb
            .shellSoft('dumpsys thermalservice | grep -iE "status|throttling"')
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, THERMAL_LINE_LIMIT);
        const joined = lines.join(' | ');
        const isThrottling = /MODERATE|SEVERE|CRITICAL/.test(joined);
        return {
            name: 'thermal status',
            isOk: !isThrottling,
            isBlocking: false,
            detail: joined || 'no thermal status line',
            fix: 'throttling active — postpone bench runs',
        };
    }

    private poolCheck(adb: AdbTarget): CheckResult {
        const lines = adb
            .shellSoft(`logcat -d | grep -i threadpool | tail -${LOGCAT_POOL_LINE_LIMIT}`)
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        return {
            name: 'threadpool log',
            isOk: true,
            isBlocking: false,
            detail: lines.length > 0 ? lines.join('\n') : 'no threadpool line yet (dladdr diagnostic runs at first setThreadpoolThreads call)',
        };
    }

    private mem(): number {
        const adb = new AdbTarget();
        const status = adb.runAsShell(`cat /proc/$(pidof ${PACKAGE_ID})/status`);
        const lines = status
            .split('\n')
            .filter((line) => /^(VmRSS|VmHWM|Threads)/.test(line))
            .map((line) => line.trim());
        if (lines.length === 0) {
            console.error('app is not running or status unreadable');
            return 1;
        }
        console.log(lines.join('\n'));
        return 0;
    }

    private thermal(): number {
        const adb = new AdbTarget();
        console.log(adb.shellSoft('dumpsys battery | grep -E "level|status|temperature"').trim());
        console.log(adb.shellSoft('dumpsys thermalservice | grep -iE "status|throttling"').trim());
        return 0;
    }

    private async cool(targetCelsius: number): Promise<number> {
        if (Number.isNaN(targetCelsius)) {
            console.error('usage: pnpm dev cool [target-celsius] (default 30)');
            return 2;
        }
        const adb = new AdbTarget();
        const startedAt = Date.now();
        const firstCelsius = this.batteryCelsius(adb);
        if (firstCelsius == null) {
            console.error('battery temperature unreadable');
            return 1;
        }
        let lastCelsius = firstCelsius;
        console.log(`battery ${lastCelsius.toFixed(1)}°C, target < ${targetCelsius}°C, poll every ${BENCH_COOL_POLL_INTERVAL_MS / 1000}s`);
        while (lastCelsius >= targetCelsius) {
            if (Date.now() - startedAt >= BENCH_COOL_TIMEOUT_MS) {
                console.error(`still ${lastCelsius.toFixed(1)}°C after ${BENCH_COOL_TIMEOUT_MS / 60000} min — likely the USB-charge plateau; decide by hand`);
                return 1;
            }
            await this.sleep(BENCH_COOL_POLL_INTERVAL_MS);
            const celsius = this.batteryCelsius(adb);
            if (celsius != null) {
                lastCelsius = celsius;
                console.log(`battery ${celsius.toFixed(1)}°C after ${Math.round((Date.now() - startedAt) / 60000)} min`);
            }
        }
        console.log(`battery ${lastCelsius.toFixed(1)}°C < ${targetCelsius}°C — ready for a bench run`);
        return 0;
    }

    private pool(): number {
        const adb = new AdbTarget();
        const lines = adb
            .shellSoft(`logcat -d | grep -i threadpool | tail -${LOGCAT_POOL_LINE_LIMIT}`)
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);
        if (lines.length === 0) {
            console.log('no threadpool line yet — the dladdr diagnostic runs at the first setThreadpoolThreads call');
            return 0;
        }
        console.log(lines.join('\n'));
        return 0;
    }

    private card(directory: string): number {
        const adb = new AdbTarget();
        const listing = adb.runAsSoft(`ls files/${directory}`);
        if (listing.includes('No such file')) {
            console.error(`files/${directory} not found on ${adb.serial}`);
            return 1;
        }
        console.log(listing.trim());
        console.log(adb.runAs(`cat files/${directory}/${RESULTS_FILE}`));
        return 0;
    }

    private pull(directory: string): number {
        const adb = new AdbTarget();
        const buffer = adb.execOut(['run-as', PACKAGE_ID, 'cat', `files/${directory}/${RESULTS_FILE}`]);
        fs.mkdirSync(OUTPUT_DIRECTORY, { recursive: true });
        const destination = path.join(OUTPUT_DIRECTORY, `${directory}-${RESULTS_FILE}`);
        fs.writeFileSync(destination, buffer);
        console.log(`${buffer.length} bytes -> ${destination}`);
        return 0;
    }

    private sleep(durationMs: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, durationMs));
    }

    private requiredArgument(value: string | undefined, usage: string): string {
        if (!value) {
            throw new Error(`missing argument — usage: pnpm dev ${usage}`);
        }
        return value;
    }

    private printChecks(checks: readonly CheckResult[]): void {
        console.log('== device doctor ==');
        for (const check of checks) {
            const marker = check.isOk ? '[ok]' : '[!!]';
            console.log(`${marker} ${check.name.padEnd(16)} ${check.detail}`);
            if (!check.isOk && check.fix) {
                console.log(`${' '.repeat(5)}fix: ${check.fix}`);
            }
        }
    }

    private printVerdict(checks: readonly CheckResult[]): number {
        const blocking = checks.filter((check) => check.isBlocking && !check.isOk);
        const warnings = checks.filter((check) => !check.isBlocking && !check.isOk);
        if (blocking.length === 0) {
            const okCount = checks.filter((check) => check.isOk).length;
            console.log(`verdict: READY (${okCount}/${checks.length})${warnings.length > 0 ? `, ${warnings.length} warning(s)` : ''}`);
            return 0;
        }
        console.log(`verdict: NOT READY — ${blocking.length} blocking issue(s)`);
        for (const check of blocking) {
            console.log(`  - ${check.name}: ${check.detail}${check.fix ? ` — fix: ${check.fix}` : ''}`);
        }
        return 1;
    }

    private printHelp(): void {
        console.log(
            [
                'pnpm dev                full bench-readiness report (READY / blocking issues)',
                'pnpm dev mem            VmRSS / VmHWM / Threads of the running app',
                'pnpm dev thermal        battery + thermal throttling status',
                'pnpm dev cool [°C]      wait for the battery to cool below the threshold (default 30)',
                'pnpm dev pool           threadpool control lines from logcat',
                'pnpm dev card <dir>     print files/<dir>/free_decode_v3_results.json',
                'pnpm dev pull <dir>     copy that file to .tmp-bench/',
                '',
                'device UI interaction (taps, typing, screenshots, app restart): Argent MCP tools',
            ].join('\n'),
        );
    }
}

if (process.argv[1] === import.meta.filename) {
    new DeviceDoctor()
        .run(process.argv.slice(2))
        .then((status) => process.exit(status))
        .catch((error: Error) => {
            console.error(error.message);
            process.exit(1);
        });
}
