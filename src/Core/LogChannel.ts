import { File, Paths } from 'expo-file-system';
import {
    consoleTransport,
    type LoggerInstance,
    logger as reactNativeLogger,
} from 'react-native-logs';
import { TiroScribeException } from '@/Exception';
import { SafeAppendFileTransport } from './SafeAppendFileTransport';
import { SafeJsonlFileTransport } from './SafeJsonlFileTransport';

/**
 * LogChannel - one named destination of the app logger: a logger instance
 * with its own transport, format and severity, plus the file it writes to
 * when it has one. The default app channel only carries human lines; the
 * tuning channel appends one JSON line per event to the journal file.
 */
export class LogChannel {
    private constructor(
        private readonly logger: LoggerInstance<string>,
        private readonly logFile: File | null,
        private readonly fileTransport: SafeJsonlFileTransport | SafeAppendFileTransport | null,
    ) {}

    /** Console lines, time and level: debug in dev, errors in release. Given a
     * log path, the same lines land there too so adb pulls a run; the previous
     * run is rotated aside at boot. */
    public static createConsole(
        severity: 'debug' | 'error',
        logPath: string | null = null,
        previousLogPath: string | null = null,
    ): LogChannel {
        const fileTransport =
            logPath === null ? null : new SafeAppendFileTransport(logPath, previousLogPath);
        const transport = fileTransport === null ? consoleTransport : [consoleTransport, fileTransport.write];
        const logger: LoggerInstance<string> = reactNativeLogger.createLogger({
            severity,
            transport,
            transportOptions: {
                colors: {
                    info: 'blueBright',
                    warn: 'yellowBright',
                    error: 'redBright',
                    debug: 'whiteBright',
                } as const,
            },
            dateFormat: 'time',
            printLevel: true,
            printDate: true,
        });
        fileTransport?.reset();

        return new LogChannel(logger, null, fileTransport);
    }

    /** The file channel: raw JSON lines appended to the named document file
     * by the safe transport's own queue, always on. */
    public static createTuning(fileName: string): LogChannel {
        const logFile = new File(Paths.document, fileName);
        const fileTransport = new SafeJsonlFileTransport(logFile);
        const logger: LoggerInstance<string> = reactNativeLogger.createLogger({
            severity: 'debug',
            transport: fileTransport.write,
            formatFunc: (_level, _extension, msgs) => msgs[0],
            printLevel: false,
            printDate: false,
        });

        return new LogChannel(logger, logFile, fileTransport);
    }

    public debug(message: string, ...args: unknown[]): void {
        this.logger.debug(message, ...args);
    }

    public info(message: string, ...args: unknown[]): void {
        this.logger.info(message, ...args);
    }

    public warn(message: string, ...args: unknown[]): void {
        this.logger.warn(message, ...args);
    }

    public error(message: string, ...args: unknown[]): void {
        this.logger.error(message, ...args);
    }

    /** One JSON journal line: the event value stamped and appended to this
     * channel's file. */
    public logEvent(event: object): void {
        this.logger.info(JSON.stringify({ ts: new Date().toISOString(), ...event }));
    }

    /** Resolves once the channel's file carries every line logged so far. */
    public async flush(): Promise<void> {
        if (this.fileTransport !== null) {
            await this.fileTransport.flush();
        }
    }

    /** The file this channel writes to.
     * @throws {TiroScribeException} When the channel writes no file. */
    public getFile(): File {
        if (this.logFile === null) {
            throw new TiroScribeException('This log channel writes no file', 'LOG_CHANNEL_WITHOUT_FILE');
        }

        return this.logFile;
    }

    public extend(extension: string): LoggerInstance<string> {
        return this.logger.extend(extension);
    }

    public getExtensions(): string[] {
        return this.logger.getExtensions();
    }

    public setSeverity(level: string): string {
        return this.logger.setSeverity(level);
    }

    public getSeverity(): string {
        return this.logger.getSeverity();
    }

    public patchConsole(): void {
        this.logger.patchConsole();
    }
}
