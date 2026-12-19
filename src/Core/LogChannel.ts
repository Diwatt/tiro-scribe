import { File, Paths } from 'expo-file-system';
import {
    consoleTransport,
    fileAsyncTransport,
    type LoggerInstance,
    logger as reactNativeLogger,
} from 'react-native-logs';
import { TiroScribeException } from '@/Exception';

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
    ) {}

    /** The human console channel: colored lines with time and level,
     * severity by environment (debug in dev, errors only in production). */
    public static createConsole(severity: 'debug' | 'error'): LogChannel {
        const logger: LoggerInstance<string> = reactNativeLogger.createLogger({
            severity,
            transport: consoleTransport,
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

        return new LogChannel(logger, null);
    }

    /** The file channel: raw JSON lines appended to the named document file
     * by the file transport's own queue, always on. */
    public static createTuning(fileName: string): LogChannel {
        const logFile = new File(Paths.document, fileName);
        const logger: LoggerInstance<string> = reactNativeLogger.createLogger({
            severity: 'debug',
            transport: fileAsyncTransport,
            transportOptions: {
                FS: { File, Paths },
                fileName: logFile.name,
                filePath: Paths.document.uri,
            },
            formatFunc: (_level, _extension, msgs) => msgs[0],
            printLevel: false,
            printDate: false,
        });

        return new LogChannel(logger, logFile);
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
